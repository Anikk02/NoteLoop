import { makeIndex, chunkText } from './rag';
import { scoreSentences, tokenize, cosineSimilarity, sentences } from './text';
import type { Chunk } from './rag';
import type { CriterionScore } from './types';

/* ------------------------------------------------------------------ */
/* Chat over documents                                                */
/* ------------------------------------------------------------------ */

function findDefinitions(text: string, query: string): string[] {
  const qTokens = new Set(tokenize(query));
  const out: string[] = [];
  const re = /([A-Z][A-Za-z \-]{2,60}) (?:is|are|refers to|means|is defined as) ([^.!?]{20,300})[.!?]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const subject = m[1].trim();
    const subjectTokens = tokenize(subject);
    const overlap = subjectTokens.filter((t) => qTokens.has(t)).length;
    if (overlap > 0 || subjectTokens.length <= 3) {
      out.push(`${subject} is${m[2]}`);
    }
    if (out.length >= 3) break;
  }
  return out;
}

function findLists(text: string, query: string): string[] {
  const qTokens = new Set(tokenize(query));
  const out: string[] = [];
  const re = /([^.!?]{10,220}?)(?: include| consists of| comprises| are as follows)[:\s]+([^.!?]{20,320})[.!?]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const head = m[1].trim();
    const headTokens = tokenize(head);
    if (headTokens.some((t) => qTokens.has(t))) {
      out.push(`${head} include${m[2]}`);
    }
    if (out.length >= 2) break;
  }
  return out;
}

export interface ChatAnswer {
  answer: string;
  sources: { text: string; position: number }[];
}

export function answerQuestion(documentText: string, question: string): ChatAnswer {
  const trimmed = question.trim();
  if (!trimmed) return { answer: 'Please ask a question about your document.', sources: [] };

  const chunks = chunkText(documentText, 800, 120);
  if (chunks.length === 0) {
    return { answer: 'This document does not contain readable text to search through.', sources: [] };
  }

  const index = makeIndex(chunks);
  const hits = index.search(trimmed, 5);

  // Combine retrieval hits with a sentence-level relevance pass so the answer
  // stays focused on the question rather than whole chunk averages.
  const sentencePool: { sentence: string; score: number; position: number }[] = [];
  for (const hit of hits) {
    for (const s of scoreSentences(hit.chunk.text, trimmed)) {
      sentencePool.push({ sentence: s.sentence, score: s.score + hit.score * 0.4, position: hit.chunk.position });
    }
  }

  const qTokens = tokenize(trimmed);
  const isDefinition = /\b(what|who)\b/i.test(trimmed) || /define|meaning of|explain/i.test(trimmed);
  const isList = /\b(list|types|kinds|examples|components|steps)\b/i.test(trimmed);

  let extra: string[] = [];
  if (isDefinition) extra = findDefinitions(documentText, trimmed);
  else if (isList) extra = findLists(documentText, trimmed);

  const top = sentencePool
    .sort((a, b) => b.score - a.score)
    .filter((s, i, arr) => arr.findIndex((x) => x.sentence === s.sentence) === i)
    .slice(0, 6);

  const meaningful = top.filter((t) => t.score > 0.12);

  if (meaningful.length === 0 && extra.length === 0) {
    return {
      answer:
        "I couldn't find anything in this document that answers that question. Try rephrasing it, or ask about a topic the document covers.",
      sources: [],
    };
  }

  const parts: string[] = [];
  if (extra.length > 0) {
    parts.push(extra.join(' '));
  }
  if (meaningful.length > 0) {
    parts.push(meaningful.map((t) => t.sentence).join(' '));
  }

  let answer = parts.join('\n\n');
  if (answer.length > 1400) answer = `${answer.slice(0, 1400).replace(/[^.!?]+$/, '')}…`;

  return {
    answer,
    sources: top.slice(0, 3).map((t) => ({ text: t.sentence, position: t.position })),
  };
}

/* ------------------------------------------------------------------ */
/* Essay grading                                                      */
/* ------------------------------------------------------------------ */

interface RubricHint {
  keywords: string[];
  weak: string[];
  strong: string[];
}

const RUBRIC_HINTS: Record<string, RubricHint> = {
  'Task Response': {
    keywords: ['argue', 'thesis', 'position', 'question', 'address', 'topic', 'relevant', 'example', 'evidence', 'support', 'claim', 'point'],
    strong: ['The essay stays on topic and supports its position with concrete examples.'],
    weak: ['Several paragraphs drift away from the central question, and key claims lack supporting examples.'],
  },
  'Coherence & Cohesion': {
    keywords: ['however', 'therefore', 'furthermore', 'moreover', 'in addition', 'consequently', 'firstly', 'secondly', 'finally', 'in conclusion', 'whereas', 'although', 'thus', 'hence', 'meanwhile', 'similarly', 'nevertheless', 'overall', 'for instance', 'for example'],
    strong: ['Ideas flow logically and linking words guide the reader between points.'],
    weak: ['Paragraphs feel disconnected — add linking phrases like "however", "furthermore" or "as a result" to guide the reader.'],
  },
  'Lexical Resource': {
    keywords: [],
    strong: ['Vocabulary is varied and mostly precise, with some good topic-specific word choices.'],
    weak: ['Word choice repeats often; try synonyms and more precise academic terms.'],
  },
  'Grammar Range & Accuracy': {
    keywords: [],
    strong: ['Sentence structures are varied and generally accurate.'],
    weak: ['Grammar errors appear in several sentences; proofread subject-verb agreement and tense consistency.'],
  },
  'Topic Development': {
    keywords: ['explain', 'develop', 'detail', 'reason', 'because', 'therefore', 'example', 'experience'],
    strong: ['Each main point is explained and developed with reasons or personal experience.'],
    weak: ['Points are stated but underdeveloped — expand each idea with a reason, detail or example.'],
  },
  'Language Use': {
    keywords: [],
    strong: ['Language is clear and natural for the most part.'],
    weak: ['Some sentences are hard to follow; simplify structures and check word forms.'],
  },
  'Organization & Coherence': {
    keywords: ['first', 'second', 'in conclusion', 'overall', 'finally', 'introduction', 'body', 'paragraph'],
    strong: ['The essay has a clear introduction, body and conclusion.'],
    weak: ['The structure is hard to follow — make the introduction, body paragraphs and conclusion easier to spot.'],
  },
  'Grammar & Mechanics': {
    keywords: [],
    strong: ['Punctuation, spelling and capitalisation are handled well.'],
    weak: ['Check punctuation, spelling and capitalisation — small mechanical errors appear throughout.'],
  },
};

function defaultHint(criterion: string): RubricHint {
  return {
    keywords: [],
    strong: [`The essay meets the expectations for "${criterion}".`],
    weak: [`The essay could be strengthened on "${criterion}" — review the rubric description and revise.`],
  };
}

function lexicalDiversity(text: string): number {
  const tokens = tokenize(text);
  if (tokens.length === 0) return 0;
  return new Set(tokens).size / tokens.length;
}

function avgSentenceLength(text: string): number {
  const sents = sentences(text);
  if (sents.length === 0) return 0;
  const words = text.trim().split(/\s+/).length;
  return words / sents.length;
}

export interface GradeResult {
  scores: CriterionScore[];
  overall: number;
  strengths: string[];
  improvements: string[];
  feedback: string;
}

export function gradeEssay(essay: string, criteria: { name: string; maxScore: number }[]): GradeResult {
  const essayTokens = new Set(tokenize(essay));
  const sents = sentences(essay);
  const diversity = lexicalDiversity(essay);
  const avgLen = avgSentenceLength(essay);
  const paragraphs = essay.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length;
  const hasIntro = /introduction|in today|nowadays|it is (often|widely)|\bI believe\b|\bI think\b/i.test(essay);
  const hasConclusion = /in conclusion|to conclude|to sum up|overall|in summary/i.test(essay);
  const wordCountValue = essay.trim() ? essay.trim().split(/\s+/).length : 0;

  const scores: CriterionScore[] = [];
  const strengths: string[] = [];
  const improvements: string[] = [];

  for (const criterion of criteria) {
    const hint = RUBRIC_HINTS[criterion.name] ?? defaultHint(criterion.name);

    const keywordHits = hint.keywords.filter((k) => essayTokens.has(k) || essay.toLowerCase().includes(k)).length;
    const keywordRatio = hint.keywords.length > 0 ? keywordHits / hint.keywords.length : 0.5;

    let ratio: number;
    const comments: string[] = [];

    if (criterion.name.includes('Lexical')) {
      ratio = diversity < 0.35 ? 0.45 : diversity < 0.5 ? 0.7 : 0.9;
      comments.push(
        diversity < 0.35
          ? 'Vocabulary repeats heavily across the essay.'
          : 'Vocabulary shows reasonable variety for the essay length.'
      );
    } else if (criterion.name.includes('Grammar') || criterion.name.includes('Mechanics')) {
      const longSentences = sents.filter((s) => s.split(/\s+/).length > 35).length;
      const penalty = longSentences > 2 ? 0.15 : 0;
      ratio = Math.min(0.92, 0.6 + keywordRatio * 0.3) - penalty;
      comments.push(
        longSentences > 2
          ? `${longSentences} sentences run very long — break them up for clarity.`
          : 'Sentence lengths are generally manageable and clear.'
      );
    } else if (criterion.name.includes('Coherence') || criterion.name.includes('Organization')) {
      const structureBonus = (hasIntro ? 0.1 : 0) + (hasConclusion ? 0.1 : 0) + (paragraphs >= 3 ? 0.1 : 0);
      ratio = Math.min(0.95, 0.4 + keywordRatio * 0.3 + structureBonus);
      comments.push(
        paragraphs < 3
          ? 'The essay reads as one block — split it into clear paragraphs.'
          : `The essay is organised into ${paragraphs} paragraphs.`
      );
      if (!hasConclusion && !hasIntro) {
        comments.push('Add a clear introduction and a concluding sentence.');
      }
    } else {
      // Task Response / Topic Development style criteria
      const devBonus = wordCountValue > 250 ? 0.1 : 0;
      ratio = Math.min(0.95, 0.35 + keywordRatio * 0.45 + devBonus);
      comments.push(
        wordCountValue < 150
          ? 'The essay is quite short for a full evaluation.'
          : 'The essay is long enough to evaluate development of ideas.'
      );
    }

    ratio = Math.max(0.2, Math.min(1, ratio));
    const score = Math.round(ratio * criterion.maxScore * 10) / 10;
    const met = ratio >= 0.65;

    if (met && hint.strong.length > 0) {
      strengths.push(hint.strong[0]);
    } else if (!met && hint.weak.length > 0) {
      improvements.push(hint.weak[0]);
    }
    for (const c of comments) {
      if (met) strengths.push(c);
      else improvements.push(c);
    }

    scores.push({ name: criterion.name, score, maxScore: criterion.maxScore, comment: comments.join(' ') });
  }

  const totalMax = criteria.reduce((s, c) => s + c.maxScore, 0);
  const totalScore = scores.reduce((s, c) => s + c.score, 0);
  const overall = Math.round((totalScore / totalMax) * 100);

  const band =
    overall >= 85
      ? 'Excellent work. '
      : overall >= 70
        ? 'Good work overall. '
        : overall >= 50
          ? 'A reasonable attempt. '
          : 'This essay needs significant revision. ';

  const feedback =
    band +
    `The essay scored ${Math.round(totalScore * 10) / 10} out of ${totalMax} against the "${criteria.length}" rubric criteria. ` +
    (improvements.length > 0
      ? `Priority areas: ${improvements.slice(0, 2).join(' ')}`
      : 'Keep refining the areas flagged above to reach the top band.');

  return { scores, overall, strengths: [...new Set(strengths)].slice(0, 5), improvements: [...new Set(improvements)].slice(0, 5), feedback };
}
