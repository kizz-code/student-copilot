import { STOPWORDS, tokenize } from './text';

// Scores unigrams and bigrams by frequency, favouring multi-word terms and terms spread over
// several paragraphs. Runs locally, so students see the concepts before any AI call.
export function extractKeyConcepts(text: string, limit = 12): string[] {
  const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim().length > 0);
  const scores = new Map<string, { count: number; paragraphs: Set<number>; display: string }>();

  paragraphs.forEach((paragraph, pIndex) => {
    for (const sentence of paragraph.split(/[.!?;:\n\u0964\u0965]+/)) {
      const tokens = tokenize(sentence).filter((t) => !/^\d+([.-]\d+)*$/.test(t));
      for (let i = 0; i < tokens.length; i++) {
        const a = tokens[i];
        if (isCandidate(a)) bump(scores, a, pIndex);
        const b = tokens[i + 1];
        if (b && isCandidate(a) && isCandidate(b)) bump(scores, `${a} ${b}`, pIndex);
      }
    }
  });

  const ranked = [...scores.entries()]
    .map(([term, s]) => {
      const words = term.split(' ').length;
      const spread = Math.min(s.paragraphs.size, 6);
      return { term, score: s.count * (words === 2 ? 2.2 : 1) * (1 + spread * 0.25) * (term.length > 5 ? 1.15 : 1) };
    })
    .filter((x) => (x.term.includes(' ') ? scores.get(x.term)!.count >= 2 : scores.get(x.term)!.count >= 3))
    .sort((a, b) => b.score - a.score);

  const picked: string[] = [];
  for (const { term } of ranked) {
    // Skip unigrams already covered by a chosen bigram (and vice versa).
    if (picked.some((p) => p.split(' ').includes(term) || term.split(' ').includes(p))) continue;
    picked.push(term);
    if (picked.length >= limit) break;
  }
  return picked.map(titleCase);
}

function isCandidate(token: string) {
  return token.length >= 3 && !STOPWORDS.has(token) && /\p{L}/u.test(token);
}

function bump(map: Map<string, { count: number; paragraphs: Set<number>; display: string }>, term: string, p: number) {
  const entry = map.get(term) ?? { count: 0, paragraphs: new Set<number>(), display: term };
  entry.count++;
  entry.paragraphs.add(p);
  map.set(term, entry);
}

function titleCase(term: string) {
  return term
    .split(' ')
    .map((w) => (w.length <= 3 && /[+#.]/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}
