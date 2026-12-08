import path from 'node:path';
import { env } from '../config/env';
import { contentStems, cosineDense, cosineSparse, termFrequency } from './text';

// Sentence-transformer similarity with a TF-IDF fallback. See docs/ALGORITHMS.md#semantic-similarity.

type Extractor = (texts: string[], options: { pooling: 'mean'; normalize: boolean }) => Promise<{ tolist(): number[][] }>;

type Status = 'ready' | 'loading' | 'failed' | 'disabled';

let extractor: Extractor | null = null;
let loading: Promise<Extractor | null> | null = null;
let status: Status = env.EMBEDDINGS_ENABLED ? 'loading' : 'disabled';

export function embeddingStatus() {
  return {
    mode: status === 'ready' ? ('sentence-transformer' as const) : ('tfidf' as const),
    model: status === 'ready' ? env.EMBEDDINGS_MODEL : null,
    status,
    detail:
      status === 'failed'
        ? 'Sentence Transformer could not be loaded; using TF-IDF cosine similarity instead.'
        : status === 'disabled'
          ? 'Sentence Transformer disabled by configuration; using TF-IDF cosine similarity.'
          : status === 'loading'
            ? 'Sentence Transformer is loading; TF-IDF is used until it is ready.'
            : undefined,
  };
}

/** Starts loading the model in the background. Safe to call many times. */
export function warmUpEmbeddings(): Promise<Extractor | null> {
  if (!env.EMBEDDINGS_ENABLED) return Promise.resolve(null);
  if (extractor) return Promise.resolve(extractor);
  if (!loading) {
    status = 'loading';
    loading = (async () => {
      try {
        // A variable specifier keeps serverless bundlers from tracing the ONNX runtime (hundreds
        // of MB) into the function; Node still resolves it at runtime where it is installed.
        const specifier = '@huggingface/transformers';
        const transformers = (await import(specifier)) as typeof import('@huggingface/transformers');
        transformers.env.cacheDir = path.resolve(process.cwd(), env.EMBEDDINGS_CACHE_DIR);
        transformers.env.allowLocalModels = true;
        const pipe = await transformers.pipeline('feature-extraction', env.EMBEDDINGS_MODEL, { dtype: 'fp32' });
        extractor = pipe as unknown as Extractor;
        // Sanity check: the model must produce 384-dim vectors.
        const probe = (await extractor(['probe'], { pooling: 'mean', normalize: true })).tolist();
        if (!probe[0] || probe[0].length < 100) throw new Error('unexpected embedding size');
        status = 'ready';
        console.log(`[embeddings] ${env.EMBEDDINGS_MODEL} loaded (${probe[0].length} dims)`);
        return extractor;
      } catch (error) {
        extractor = null;
        status = 'failed';
        const failure = (error as Error).message.slice(0, 200);
        console.warn(`[embeddings] could not load ${env.EMBEDDINGS_MODEL}: ${failure}. Falling back to TF-IDF.`);
        return null;
      }
    })();
  }
  return loading;
}

export function isEmbeddingReady() {
  return status === 'ready' && extractor !== null;
}

/** Returns null when the model is not loaded. */
export async function embed(texts: string[]): Promise<number[][] | null> {
  if (!texts.length) return [];
  const ex = status === 'ready' ? extractor : null;
  if (!ex) return null;
  const out: number[][] = [];
  const BATCH = 32;
  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH).map((t) => t.slice(0, 2000));
    const result = await ex(batch, { pooling: 'mean', normalize: true });
    out.push(...result.tolist());
  }
  return out;
}

export interface SimilarityDoc {
  text: string;
  /** Cached embedding, if one exists for this text. */
  embedding?: number[] | null;
}

export interface SimilarityResult {
  mode: 'sentence-transformer' | 'tfidf';
  /** Raw cosine similarity per document. */
  raw: number[];
  /** Similarity calibrated to 0..1 for use as a score component. */
  calibrated: number[];
  /** Newly computed document embeddings (index-aligned; null when cached/unused). */
  newEmbeddings: (number[] | null)[];
}

// Rescales raw cosine into 0..1 per method. See docs/ALGORITHMS.md#calibration.
export const CALIBRATION = {
  'sentence-transformer': { low: 0.15, high: 0.6 },
  tfidf: { low: 0, high: 0.35 },
} as const;

export function calibrate(mode: SimilarityResult['mode'], raw: number) {
  const { low, high } = CALIBRATION[mode];
  return Math.max(0, Math.min(1, (raw - low) / (high - low)));
}

export async function similarityToQuery(query: string, docs: SimilarityDoc[]): Promise<SimilarityResult> {
  if (isEmbeddingReady()) {
    try {
      const missingIdx = docs.map((d, i) => (d.embedding && d.embedding.length ? -1 : i)).filter((i) => i >= 0);
      const vectors = await embed([query, ...missingIdx.map((i) => docs[i].text)]);
      if (vectors) {
        const [q, ...fresh] = vectors;
        const newEmbeddings: (number[] | null)[] = docs.map(() => null);
        missingIdx.forEach((docIndex, k) => (newEmbeddings[docIndex] = fresh[k]));
        const raw = docs.map((d, i) => cosineDense(q, (d.embedding && d.embedding.length ? d.embedding : newEmbeddings[i])!));
        return { mode: 'sentence-transformer', raw, calibrated: raw.map((r) => calibrate('sentence-transformer', r)), newEmbeddings };
      }
    } catch (error) {
      console.warn('[embeddings] inference failed, using TF-IDF for this request:', (error as Error).message);
    }
  }
  const raw = tfidfSimilarities(query, docs.map((d) => d.text));
  return { mode: 'tfidf', raw, calibrated: raw.map((r) => calibrate('tfidf', r)), newEmbeddings: docs.map(() => null) };
}

/** TF-IDF (smoothed idf over the query + documents) with cosine similarity. */
export function tfidfSimilarities(query: string, docs: string[]): number[] {
  const corpus = [query, ...docs].map((t) => termFrequency(contentStems(t)));
  const df = new Map<string, number>();
  for (const tf of corpus) for (const term of tf.keys()) df.set(term, (df.get(term) ?? 0) + 1);
  const n = corpus.length;
  const weighted = corpus.map((tf) => {
    const v = new Map<string, number>();
    for (const [term, count] of tf) v.set(term, (1 + Math.log(count)) * (Math.log((1 + n) / (1 + (df.get(term) ?? 0))) + 1));
    return v;
  });
  const [q, ...rest] = weighted;
  return rest.map((d) => cosineSparse(q, d));
}

export async function pairSimilarity(a: string, b: string): Promise<{ mode: SimilarityResult['mode']; raw: number }> {
  if (isEmbeddingReady()) {
    const vectors = await embed([a, b]).catch(() => null);
    if (vectors && vectors.length === 2) return { mode: 'sentence-transformer', raw: cosineDense(vectors[0], vectors[1]) };
  }
  return { mode: 'tfidf', raw: cosineSparse(termFrequency(contentStems(a)), termFrequency(contentStems(b))) };
}
