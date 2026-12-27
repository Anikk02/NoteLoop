export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'any', 'can', 'had', 'her',
  'was', 'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'its', 'new',
  'now', 'old', 'see', 'two', 'way', 'who', 'did', 'yes', 'this', 'that', 'with',
  'have', 'from', 'they', 'will', 'would', 'there', 'their', 'what', 'about', 'which',
  'when', 'were', 'been', 'also', 'into', 'than', 'then', 'them', 'these', 'those',
  'such', 'each', 'because', 'while', 'being', 'under', 'over', 'between', 'after',
  'before', 'could', 'other', 'some', 'more', 'most', 'only', 'very', 'just', 'like',
  'does', 'done', 'doing', 'both', 'many', 'much', 'same', 'well', 'even', 'still',
]);

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function sentences(text: string): string[] {
  return (
    text
      .replace(/\s+/g, ' ')
      .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
      ?.map((s) => s.trim())
      .filter((s) => s.length > 0) ?? []
  );
}

export function scoreSentences(text: string, query: string): { sentence: string; score: number }[] {
  const queryTokens = new Set(tokenize(query));
  return sentences(text).map((sentence) => {
    const tokens = tokenize(sentence);
    if (tokens.length === 0) return { sentence, score: 0 };
    let matches = 0;
    for (const t of tokens) if (queryTokens.has(t)) matches += 1;
    return { sentence, score: matches / Math.sqrt(tokens.length) };
  });
}
