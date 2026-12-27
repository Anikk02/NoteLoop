import { nanoid } from '../lib/nanoid';
import { cosineSimilarity, tokenize } from './text';

export interface EmbeddedChunk {
  id: string;
  text: string;
  vector: number[];
}

export interface Chunk {
  id: string;
  text: string;
  position: number;
}

export function chunkText(text: string, targetSize = 700, overlap = 120): Chunk[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [clean];

  const chunks: Chunk[] = [];
  let current = '';
  let position = 0;

  for (const sentence of sentences) {
    if (current.length + sentence.length > targetSize && current) {
      chunks.push({ id: `c${position}`, text: current.trim(), position });
      position += 1;
      const words = current.split(/\s+/);
      current = words.slice(Math.max(0, words.length - Math.ceil(overlap / 6))).join(' ');
    }
    current += ` ${sentence}`;
  }
  if (current.trim()) {
    chunks.push({ id: `c${position}`, text: current.trim(), position });
  }
  return chunks;
}

export function embedText(text: string): number[] {
  const tokens = tokenize(text);
  const counts = new Map<string, number>();
  for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1);

  const maxFreq = Math.max(...counts.values(), 1);
  const vec: number[] = [];
  for (const [term, freq] of counts) {
    vec.push((freq / maxFreq) * (1 + Math.log(term.length)));
  }

  // Pad / hash-extend to a fixed dimension so vectors from different chunks
  // are comparable in length.
  const dim = 384;
  const fixed = new Array<number>(dim).fill(0);
  for (let i = 0; i < counts.size && i < dim; i++) {
    fixed[i] = vec[i] ?? 0;
  }
  return fixed;
}

export interface RetrievalHit {
  chunk: Chunk;
  score: number;
}

export class SimpleFaiss {
  private vectors: number[][] = [];
  private chunks: Chunk[] = [];

  constructor(chunks: Chunk[]) {
    this.chunks = chunks;
    this.vectors = chunks.map((c) => embedText(c.text));
  }

  search(query: string, k = 4): RetrievalHit[] {
    if (this.chunks.length === 0) return [];
    const qv = embedText(query);
    const hits = this.chunks
      .map((chunk, i) => ({
        chunk,
        score: cosineSimilarity(qv, this.vectors[i]),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.min(k, this.chunks.length));
    return hits.filter((h) => h.score > 0.02 || h.chunk.position === 0);
  }
}

export function makeIndex(chunks: Chunk[]): SimpleFaiss {
  return new SimpleFaiss(chunks);
}

export function makeChunkId(): string {
  return nanoid();
}
