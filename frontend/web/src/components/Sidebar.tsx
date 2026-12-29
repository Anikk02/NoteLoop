import { NavLink, Link, useLocation } from 'react-router-dom';
import {
  GraduationCap,
  MessageSquareText,
  ClipboardCheck,
  CalendarDays,
  NotebookPen,
  Calculator,
  ListTodo,
  LayoutDashboard,
  Layers3,
  AudioLines,
  CalendarPlus,
  Camera,
  UserRound,
  X,
} from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
  mobile: boolean;
}

const NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/documents', label: 'Study Chat', icon: MessageSquareText },
  { to: '/app/essays', label: 'Essay & Email Grader', icon: ClipboardCheck },
  { to: '/app/planner', label: 'Planner', icon: ListTodo },
  { to: '/app/timetable', label: 'Timetable', icon: CalendarDays },
  { to: '/app/notes', label: 'Notes', icon: NotebookPen },
  { to: '/app/gpa', label: 'GPA Calculator', icon: Calculator },
  { to: '/app/practice', label: 'Practice & Focus', icon: Layers3 },
  { to: '/app/audio-recap', label: 'Audio Recap', icon: AudioLines },
  { to: '/app/syllabus', label: 'Syllabus to Plan', icon: CalendarPlus },
  { to: '/app/snap-solve', label: 'Snap to Solve', icon: Camera },
  { to: '/app/profile', label: 'Profile', icon: UserRound },
];

export default function Sidebar({ open, onClose, mobile }: Props) {
  const location = useLocation();

  if (mobile) {
    return (
      <>
        {open && (
          <div className="fixed inset-0 z-40 bg-ink-900/50 backdrop-blur-sm lg:hidden animate-fade-in" onClick={onClose} />
        )}
        <aside
          className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-ink-100 bg-white transition-transform duration-300 lg:hidden ${
            open ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex h-16 items-center justify-between px-5">
            <Link to="/app" className="flex items-center gap-2.5" onClick={onClose}>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-emerald-700 text-white shadow-card">
                <GraduationCap className="h-5 w-5" />
              </div>
              <span className="font-display text-lg font-bold text-ink-900">NoteLoop</span>
            </Link>
            <button onClick={onClose} className="rounded-lg p-2 text-ink-400 hover:bg-ink-100" aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
          </div>
          <NavList onNavigate={onClose} location={location} />
        </aside>
      </>
    );
  }

  return (
    <aside className="hidden lg:flex fixed inset-y-0 left-0 z-40 w-72 flex-col border-r border-ink-100 bg-white">
      <div className="flex h-16 items-center px-5">
        <Link to="/app" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-emerald-700 text-white shadow-card">
            <GraduationCap className="h-5 w-5" />
          </div>
          <span className="font-display text-lg font-bold text-ink-900">NoteLoop</span>
        </Link>
      </div>
      <NavList location={location} />
      <div className="mt-auto p-4">
        <div className="rounded-2xl bg-gradient-to-br from-brand-600 to-emerald-800 p-4 text-white">
          <p className="text-sm font-semibold">Unlock your potential</p>
          <p className="mt-1 text-xs leading-relaxed text-brand-100">
            Upload a document, ask questions, and grade essays — all in one place.
          </p>
        </div>
      </div>
    </aside>
  );
}

function NavList({ onNavigate, location }: { onNavigate?: () => void; location: ReturnType<typeof useLocation> }) {
  return (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4 scrollbar-thin">
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
              isActive
                ? 'bg-brand-50 text-brand-700 shadow-sm'
                : 'text-ink-600 hover:bg-ink-50 hover:text-ink-900'
            }`
          }
        >
          <Icon className="h-5 w-5 shrink-0" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
