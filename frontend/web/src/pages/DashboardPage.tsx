import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageSquareText,
  ListTodo,
  NotebookPen,
  ClipboardCheck,
  CalendarDays,
  Upload,
  ArrowRight,
  Flame,
  CheckCircle2,
  Clock,
  Calculator,
  BrainCircuit,
  AudioLines,
  CalendarPlus,
  Camera,
} from 'lucide-react';
import { api } from '@/lib/api';
import type { TaskRow, NoteRow, DocumentRow, ScheduleEventRow } from '@/lib/types';
import { WEEK_DAYS } from '@/lib/types';
import { isOverdue, isDueSoon, relativeDay } from '@/lib/utils';

const EVENT_DOT: Record<string, string> = {
  emerald: 'bg-emerald-500',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
};

interface Stats {
  documents: number;
  openTasks: number;
  notes: number;
  todayClasses: number;
}

const QUICK_ACTIONS = [
  { to: '/app/documents', label: 'Chat with a document', icon: MessageSquareText, tint: 'bg-sky-50 text-sky-600' },
  { to: '/app/essays', label: 'Grade essay or email', icon: ClipboardCheck, tint: 'bg-amber-50 text-amber-600' },
  { to: '/app/planner', label: 'Add a task', icon: ListTodo, tint: 'bg-brand-50 text-brand-600' },
  { to: '/app/timetable', label: 'View timetable', icon: CalendarDays, tint: 'bg-violet-50 text-violet-600' },
  { to: '/app/notes', label: 'Write a note', icon: NotebookPen, tint: 'bg-rose-50 text-rose-600' },
  { to: '/app/gpa', label: 'Calculate GPA', icon: Calculator, tint: 'bg-teal-50 text-teal-600' },
  { to: '/app/practice', label: 'Practice & focus', icon: BrainCircuit, tint: 'bg-brand-50 text-brand-600' },
  { to: '/app/audio-recap', label: 'Audio recap', icon: AudioLines, tint: 'bg-sky-50 text-sky-600' },
  { to: '/app/syllabus', label: 'Syllabus to plan', icon: CalendarPlus, tint: 'bg-violet-50 text-violet-600' },
  { to: '/app/snap-solve', label: 'Snap to solve', icon: Camera, tint: 'bg-emerald-50 text-emerald-600' },
];

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [recentDocs, setRecentDocs] = useState<DocumentRow[]>([]);
  const [todaySchedule, setTodaySchedule] = useState<ScheduleEventRow[]>([]);

  useEffect(() => {
    void (async () => {
      const todayName = WEEK_DAYS[(new Date().getDay() + 6) % 7];

      const [docsRes, tasksRes, notesRes, scheduleRes] = await Promise.all([
        api.from('documents').select('id,title,created_at', { count: 'exact' }).order('created_at', { ascending: false }).limit(50),
        api.from('tasks').select('*').order('due_date', { ascending: true }),
        api.from('notes').select('id', { count: 'exact', head: true }),
        api.from('schedule_events').select('*').eq('day', todayName).order('start_time'),
      ]);

      const allTasks = (tasksRes.data ?? []) as TaskRow[];
      setTasks(allTasks.filter((t) => !t.done).slice(0, 5));
      setRecentDocs(((docsRes.data ?? []) as DocumentRow[]).slice(0, 4));
      setTodaySchedule((scheduleRes.data ?? []) as ScheduleEventRow[]);
      setStats({
        documents: docsRes.count ?? docsRes.data?.length ?? 0,
        openTasks: allTasks.filter((t) => !t.done).length,
        notes: notesRes.count ?? 0,
        todayClasses: scheduleRes.data?.length ?? 0,
      });
    })();
  }, []);

  const statCards = [
    { label: 'Documents', value: stats?.documents ?? 0, icon: MessageSquareText, tint: 'text-sky-600 bg-sky-50' },
    { label: 'Open tasks', value: stats?.openTasks ?? 0, icon: ListTodo, tint: 'text-brand-600 bg-brand-50' },
    { label: 'Notes', value: stats?.notes ?? 0, icon: NotebookPen, tint: 'text-rose-600 bg-rose-50' },
    { label: "Classes today", value: stats?.todayClasses ?? 0, icon: CalendarDays, tint: 'text-violet-600 bg-violet-50' },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 via-emerald-800 to-teal-900 p-6 text-white shadow-lift md:p-8">
        <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-20 right-32 h-48 w-48 rounded-full bg-emerald-400/20 blur-2xl" />
        <div className="relative">
          <p className="text-sm font-medium text-brand-200">
            {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold md:text-3xl">Welcome back, scholar</h2>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-brand-100 md:text-base">
            Upload a PDF, ask questions about it, grade your essays, and keep your whole student life organised — in one place.
          </p>
          <Link
            to="/app/documents"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 shadow transition hover:bg-brand-50"
          >
            <Upload className="h-4 w-4" />
            Upload a document
          </Link>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {statCards.map(({ label, value, icon: Icon, tint }) => (
          <Link key={label} to={label === 'Open tasks' ? '/app/planner' : label === 'Documents' ? '/app/documents' : label === 'Notes' ? '/app/notes' : '/app/timetable'} className="rounded-2xl border border-ink-100 bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift">
            <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${tint}`}>
              <Icon className="h-5 w-5" />
            </div>
            <p className="mt-3 font-display text-2xl font-bold text-ink-900">{value}</p>
            <p className="text-xs font-medium text-ink-500">{label}</p>
          </Link>
        ))}
      </div>

      {/* Quick actions */}
      <section>
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-500">Quick actions</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {QUICK_ACTIONS.map(({ to, label, icon: Icon, tint }) => (
            <Link
              key={to + label}
              to={to}
              className="group flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift"
            >
              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tint}`}>
                <Icon className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium text-ink-800">{label}</span>
              <ArrowRight className="ml-auto h-4 w-4 text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Upcoming tasks */}
        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
              <Clock className="h-4 w-4 text-brand-600" /> Upcoming deadlines
            </h3>
            <Link to="/app/planner" className="text-xs font-medium text-brand-600 hover:text-brand-700">
              View all
            </Link>
          </div>
          <div className="mt-4 space-y-2">
            {tasks.length === 0 && (
              <p className="rounded-xl bg-ink-50 px-4 py-6 text-center text-sm text-ink-500">
                No open tasks. Enjoy the calm!
              </p>
            )}
            {tasks.map((task) => {
              const overdue = isOverdue(task.due_date);
              const soon = isDueSoon(task.due_date);
              return (
                <Link to="/app/planner"
                  key={task.id}
                  className="flex items-center gap-3 rounded-xl border border-ink-100 px-4 py-3 transition hover:border-brand-200"
                >
                  <div className={`h-2 w-2 shrink-0 rounded-full ${overdue ? 'bg-red-500' : soon ? 'bg-amber-500' : 'bg-ink-300'}`} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink-900">{task.title}</p>
                    {task.course && <p className="truncate text-xs text-ink-500">{task.course}</p>}
                  </div>
                  {task.due_date && (
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                      overdue ? 'bg-red-50 text-red-600' : soon ? 'bg-amber-50 text-amber-700' : 'bg-ink-100 text-ink-600'
                    }`}>
                      {relativeDay(task.due_date)}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </section>

        {/* Today's classes */}
        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
              <CalendarDays className="h-4 w-4 text-violet-500" /> Today's classes
            </h3>
            <Link to="/app/timetable" className="text-xs font-medium text-brand-600 hover:text-brand-700">
              Timetable
            </Link>
          </div>
          <div className="mt-4 space-y-2">
            {todaySchedule.length === 0 && (
              <p className="rounded-xl bg-ink-50 px-4 py-6 text-center text-sm text-ink-500">
                No classes scheduled for today.
              </p>
            )}
            {todaySchedule.map((ev) => (
              <div key={ev.id} className="flex items-center gap-3 rounded-xl border border-ink-100 px-4 py-3">
                <span className="text-sm font-semibold text-ink-900">
                  {ev.start_time.slice(0, 5)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink-900">{ev.title}</p>
                  {ev.location && <p className="truncate text-xs text-ink-500">{ev.location}</p>}
                </div>
                <span className={`h-2.5 w-2.5 rounded-full ${EVENT_DOT[ev.color] ?? 'bg-emerald-500'}`} />
              </div>
            ))}
          </div>
        </section>

        {/* Recent documents */}
        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-card lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
              <MessageSquareText className="h-4 w-4 text-sky-500" /> Recent documents
            </h3>
            <Link to="/app/documents" className="text-xs font-medium text-brand-600 hover:text-brand-700">
              Open study chat
            </Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentDocs.length === 0 && (
              <p className="rounded-xl bg-ink-50 px-4 py-6 text-center text-sm text-ink-500 sm:col-span-2 lg:col-span-4">
                Nothing uploaded yet. Your documents will appear here.
              </p>
            )}
            {recentDocs.map((doc) => (
              <Link
                key={doc.id}
                to={`/app/documents?doc=${doc.id}`}
                className="group rounded-xl border border-ink-100 p-4 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                  <MessageSquareText className="h-5 w-5" />
                </div>
                <p className="mt-2.5 truncate text-sm font-semibold text-ink-900">{doc.title}</p>
                <p className="text-xs text-ink-500">
                  {new Date(doc.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                </p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
