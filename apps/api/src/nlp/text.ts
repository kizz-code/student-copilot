export const STOPWORDS = new Set(
  `a about above after again against all also am an and any are as at be because been before being below between both but by
  can could did do does doing down during each either etc few for from further had has have having he her here hers herself him
  himself his how however i if in into is it its itself just let like may me might more most must my myself no nor not of off on
  once one only or other our ours ourselves out over own per same shall she should so some such than that the their theirs them
  themselves then there these they this those through thus to too under until up upon us use used uses using very via was we were
  what when where which while who whom why will with within without would yet you your yours yourself yourselves
  e.g i.e eg ie vs etc also often usually many much several various called known different another every new well
  first second third example examples following based include includes including therefore since given make makes made
  take takes taken took place places allow allows allowed contain contains small large major main mainly mostly called
  important common able need needs needed help helps way ways part parts`.split(/\s+/),
);

// Unicode-aware so notes in any script survive. Latin accents are folded; marks in other
// scripts (Devanagari vowel signs, for example) are kept because they are part of the word.
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}+#.\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Lowercased word tokens (keeps tokens like c++, c#, node.js). */
export function tokenize(text: string): string[] {
  return normalizeText(text)
    .split(' ')
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((t) => t.length > 0);
}

// Light English suffix stemming ("produce/produces/produced" share a stem). Tokens that are
// not plain a-z, including every non-Latin token, are returned unchanged.
export function stem(token: string): string {
  if (token.length <= 3 || !/^[a-z]+$/.test(token)) return token;
  let t = token;
  if (t.endsWith('ies') && t.length > 4) t = t.slice(0, -3) + 'y';
  else if (t.endsWith('ations') && t.length > 8) t = t.slice(0, -6);
  else if (t.endsWith('ation') && t.length > 7) t = t.slice(0, -5);
  else if (t.endsWith('ing') && t.length > 5) t = t.slice(0, -3);
  else if (t.endsWith('ed') && t.length > 4) t = t.slice(0, -2);
  else if (/(ss|x|z|ch|sh)es$/.test(t)) t = t.slice(0, -2);
  else if (t.endsWith('s') && !t.endsWith('ss') && t.length > 3) t = t.slice(0, -1);
  if (t.endsWith('e') && t.length > 4) t = t.slice(0, -1);
  return t;
}

export function contentTokens(text: string): string[] {
  return tokenize(text).filter((t) => !STOPWORDS.has(t) && (t.length > 1 || /\d/.test(t)));
}

export function contentStems(text: string): string[] {
  return contentTokens(text).map(stem);
}

export function termFrequency(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  return tf;
}

export function cosineSparse(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [, v] of a) na += v * v;
  for (const [, v] of b) nb += v * v;
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  for (const [k, v] of small) {
    const w = large.get(k);
    if (w) dot += v * w;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function cosineDense(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function lexicalSimilarity(a: string, b: string): number {
  return cosineSparse(termFrequency(contentStems(a)), termFrequency(contentStems(b)));
}

/** Word n-gram shingles used to verify that an excerpt really occurs in a document. */
export function shingles(text: string, n = 3): Set<string> {
  const tokens = tokenize(text);
  const out = new Set<string>();
  if (tokens.length < n) {
    if (tokens.length) out.add(tokens.join(' '));
    return out;
  }
  for (let i = 0; i <= tokens.length - n; i++) out.add(tokens.slice(i, i + n).join(' '));
  return out;
}

export function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export function clamp01(x: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
}

export function round(x: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(x * f) / f;
}
