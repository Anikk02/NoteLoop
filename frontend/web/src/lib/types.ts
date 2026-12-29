export interface DocumentRow {
  id: string;
  title: string;
  filename: string;
  content: string;
  size: number;
  created_at: string;
}

export interface ChatMessageRow {
  id: string;
  document_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface RubricCriterion {
  name: string;
  maxScore: number;
}

export interface RubricRow {
  id: string;
  name: string;
  type: 'preset' | 'custom';
  criteria: RubricCriterion[];
  created_at: string;
}

export interface CriterionScore {
  name: string;
  score: number;
  maxScore: number;
  comment: string;
}

export interface EssayEvaluationRow {
  id: string;
  rubric_id: string | null;
  kind?: 'essay' | 'email';
  rubric_name: string;
  essay_title: string;
  essay_text: string;
  word_count: number;
  overall_score: number;
  scores: CriterionScore[];
  strengths: string[];
  improvements: string[];
  feedback: string;
  created_at: string;
}

export interface TaskRow {
  id: string;
  title: string;
  course: string;
  due_date: string | null;
  priority: 'low' | 'medium' | 'high';
  done: boolean;
  created_at: string;
}

export type WeekDay = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

export const WEEK_DAYS: WeekDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export interface ScheduleEventRow {
  id: string;
  title: string;
  day: WeekDay;
  start_time: string;
  end_time: string;
  location: string;
  color: string;
  created_at: string;
}

export interface NoteRow {
  id: string;
  title: string;
  content: string;
  subject: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface GpaCourseRow {
  id: string;
  name: string;
  credits: number;
  letter_grade: string;
  country: string;
  semester: string;
  program_id: string | null;
  created_at: string;
}
