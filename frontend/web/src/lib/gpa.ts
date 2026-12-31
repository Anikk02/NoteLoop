export const COUNTRY_GRADE_POINTS: Record<'US' | 'IN', Record<string, number>> = { US: {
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
}, IN: { O: 10, 'A+': 9, A: 8, 'B+': 7, B: 6, C: 5, P: 4, F: 0 } };

export const GRADE_POINTS = COUNTRY_GRADE_POINTS.US;
export const GRADE_OPTIONS = Object.keys(GRADE_POINTS);

export function computeGpa(courses: { credits: number; letter_grade: string; country?: string }[], country: 'US' | 'IN' = 'US', semester?: string): number {
  courses = courses.filter((c) => (c.country ?? 'US') === country && (!semester || ((c as { semester?: string }).semester || 'Semester 1') === semester));
  const totalCredits = courses.reduce((sum, c) => sum + c.credits, 0);
  if (totalCredits === 0) return 0;
  const points = courses.reduce(
    (sum, c) => sum + c.credits * (COUNTRY_GRADE_POINTS[country][c.letter_grade] ?? 0),
    0
  );
  return points / totalCredits;
}
