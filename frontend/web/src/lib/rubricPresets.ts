import type { RubricCriterion, RubricRow } from './types';

export const IELTS_CRITERIA: RubricCriterion[] = [
  { name: 'Task Response', maxScore: 9 },
  { name: 'Coherence & Cohesion', maxScore: 9 },
  { name: 'Lexical Resource', maxScore: 9 },
  { name: 'Grammar Range & Accuracy', maxScore: 9 },
];

export const TOEFL_CRITERIA: RubricCriterion[] = [
  { name: 'Topic Development', maxScore: 5 },
  { name: 'Language Use', maxScore: 5 },
  { name: 'Organization & Coherence', maxScore: 5 },
  { name: 'Grammar & Mechanics', maxScore: 5 },
];

export const STANDARD_ACADEMIC_CRITERIA: RubricCriterion[] = [
  { name: 'Thesis & task response', maxScore: 25 },
  { name: 'Organization & coherence', maxScore: 20 },
  { name: 'Evidence & development', maxScore: 25 },
  { name: 'Language & vocabulary', maxScore: 15 },
  { name: 'Grammar & mechanics', maxScore: 15 },
];

export function presetRubric(id: string, name: string, criteria: RubricCriterion[]): RubricRow {
  return {
    id,
    name,
    type: 'preset',
    criteria,
    created_at: new Date().toISOString(),
  };
}

export const PRESET_RUBRICS: RubricRow[] = [
  presetRubric('preset-ielts', 'IELTS Writing Task 2', IELTS_CRITERIA),
  presetRubric('preset-toefl', 'TOEFL Independent Essay', TOEFL_CRITERIA),
];

export const DEFAULT_ACADEMIC_RUBRIC = presetRubric(
  'preset-academic-100',
  'Standard Academic · 100 points',
  STANDARD_ACADEMIC_CRITERIA
);
