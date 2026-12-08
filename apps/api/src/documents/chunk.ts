// Splitting and sampling of long documents: see docs/ALGORITHMS.md#long-documents.

export interface Chunk {
  index: number;
  text: string;
}

export function splitIntoChunks(text: string, chunkChars: number): Chunk[] {
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const pieces: string[] = [];
  for (const p of paragraphs) {
    if (p.length <= chunkChars) pieces.push(p);
    else pieces.push(...splitLongParagraph(p, chunkChars));
  }

  const chunks: string[] = [];
  let current = '';
  for (const piece of pieces) {
    if (current && current.length + piece.length + 2 > chunkChars) {
      chunks.push(current);
      current = piece;
    } else {
      current = current ? `${current}\n\n${piece}` : piece;
    }
  }
  if (current) chunks.push(current);
  return chunks.map((t, i) => ({ index: i + 1, text: t }));
}

function splitLongParagraph(paragraph: string, chunkChars: number): string[] {
  const sentences = paragraph.split(/(?<=[.!?])\s+/);
  const out: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (s.length > chunkChars) {
      if (current) out.push(current);
      current = '';
      for (let i = 0; i < s.length; i += chunkChars) out.push(s.slice(i, i + chunkChars));
      continue;
    }
    if (current && current.length + s.length + 1 > chunkChars) {
      out.push(current);
      current = s;
    } else current = current ? `${current} ${s}` : s;
  }
  if (current) out.push(current);
  return out;
}

export function selectChunksForBudget(chunks: Chunk[], maxChars: number): { selected: Chunk[]; truncated: boolean } {
  const total = chunks.reduce((s, c) => s + c.text.length, 0);
  if (total <= maxChars) return { selected: chunks, truncated: false };
  const avg = total / chunks.length;
  const budgetCount = Math.max(1, Math.floor(maxChars / avg));
  const picked = new Set<number>();
  if (budgetCount === 1) picked.add(0);
  else {
    for (let k = 0; k < budgetCount; k++) picked.add(Math.round((k * (chunks.length - 1)) / (budgetCount - 1)));
  }
  const selected: Chunk[] = [];
  let used = 0;
  for (const i of [...picked].sort((a, b) => a - b)) {
    if (used + chunks[i].text.length > maxChars && selected.length) continue;
    selected.push(chunks[i]);
    used += chunks[i].text.length;
  }
  return { selected, truncated: true };
}
