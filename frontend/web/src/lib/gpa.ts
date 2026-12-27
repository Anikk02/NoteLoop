export const GRADE_POINTS: Record<string, number> = {
  'A+': 4.0,
  A: 4.0,
  'A-': 3.7,
  'B+': 3.3,
  B: 3.0,
  'B-': 2.7,
  'C+': 2.3,
  C: 2.0,
  'C-': 1.7,
  'D+': 1.3,
  D: 1.0,
  F: 0.0,
};

export const GRADE_OPTIONS = Object.keys(GRADE_POINTS);

export function computeGpa(courses: { credits: number; letter_grade: string }[]): number {
  const totalCredits = courses.reduce((sum, c) => sum + c.credits, 0);
  if (totalCredits === 0) return 0;
  const points = courses.reduce(
    (sum, c) => sum + c.credits * (GRADE_POINTS[c.letter_grade] ?? 0),
    0
  );
  return points / totalCredits;
}
