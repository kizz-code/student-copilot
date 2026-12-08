export {};
/**
 * Verifies that the all-MiniLM-L6-v2 Sentence Transformer loads and produces sensible similarities.
 *   npm run embeddings:check -w @copilot/api
 * The first run downloads the model (~90 MB) into EMBEDDINGS_CACHE_DIR.
 */
process.env.SESSION_SECRET ??= 'embedding-check-only-secret';
process.env.DATABASE_URL ??= 'postgresql://unused';

const { embeddingStatus, similarityToQuery, warmUpEmbeddings } = await import('../src/nlp/embeddings');

const started = Date.now();
await warmUpEmbeddings();
console.log('status:', embeddingStatus(), `(${Date.now() - started} ms)`);

const query = 'I want to learn machine learning for healthcare and build predictive models';
const docs = [
  'Disease risk prediction using patient records and gradient boosting classifiers',
  'Responsive portfolio website built with HTML, CSS and JavaScript',
  'Network intrusion detection using packet capture and anomaly detection',
];
const result = await similarityToQuery(query, docs.map((text) => ({ text })));
console.log('mode:', result.mode);
docs.forEach((d, i) => console.log(`${result.raw[i].toFixed(3)} raw / ${result.calibrated[i].toFixed(3)} calibrated  ${d}`));
