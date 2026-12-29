import { useLocation } from 'react-router-dom';
import { LogOut, Menu } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import Sidebar from '@/components/Sidebar';

interface Props {
  onMenuClick: () => void;
}

const TITLES: Record<string, { title: string; subtitle: string }> = {
  '/app': { title: 'Dashboard', subtitle: 'Your study command center' },
  '/app/documents': { title: 'Study Chat', subtitle: 'Upload documents and ask questions' },
  '/app/essays': { title: 'Essay & Email Grader', subtitle: 'Evaluate essays and emails against a rubric' },
  '/app/planner': { title: 'Planner', subtitle: 'Assignments, deadlines and priorities' },
  '/app/timetable': { title: 'Timetable', subtitle: 'Your weekly class schedule' },
  '/app/notes': { title: 'Notes', subtitle: 'Capture and organise study notes' },
  '/app/gpa': { title: 'GPA Calculator', subtitle: 'Track your grade point average' },
  '/app/practice': { title: 'Practice & Focus', subtitle: 'Flashcards, quizzes and focus timer' },
  '/app/audio-recap': { title: 'Audio Recap', subtitle: 'Listen to a spoken summary' },
  '/app/syllabus': { title: 'Syllabus to Plan', subtitle: 'Import deadlines and classes' },
  '/app/snap-solve': { title: 'Snap to Solve', subtitle: 'Photo help and step-by-step explanations' },
  '/app/profile': { title: 'Profile', subtitle: 'Manage your account and GPA scale' },
};

export default function TopBar({ onMenuClick }: Props) {
  const location = useLocation();
  const info = TITLES[location.pathname] ?? { title: 'NoteLoop', subtitle: '' };
  const { signOut } = useAuth();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-ink-100 bg-white/80 px-4 backdrop-blur-lg md:px-8">
      <button
        onClick={onMenuClick}
        className="rounded-lg p-2 text-ink-500 transition hover:bg-ink-100 lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>
      <div className="min-w-0">
        <h1 className="truncate text-base font-semibold text-ink-900 md:text-lg">{info.title}</h1>
        <p className="hidden truncate text-xs text-ink-500 md:block">{info.subtitle}</p>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <span className="hidden rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-700 sm:inline-block">
          {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
        </span>
        <button onClick={signOut} className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-ink-500 hover:bg-ink-100 hover:text-ink-900" aria-label="Sign out"><LogOut className="h-4 w-4" /><span className="hidden sm:inline">Sign out</span></button>
      </div>
    </header>
  );
}
