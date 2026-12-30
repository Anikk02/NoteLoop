import { Link } from 'react-router-dom';
import {
  GraduationCap,
  MessageSquareText,
  ClipboardCheck,
  CalendarDays,
  NotebookPen,
  Calculator,
  ListTodo,
  ArrowRight,
  Sparkles,
  FileSearch,
  BrainCircuit,
  LayoutDashboard,
  Mic,
  Layers3,
  AudioLines,
  CalendarPlus,
  Camera,
} from 'lucide-react';

const FEATURES = [
  {
    icon: LayoutDashboard,
    title: 'Study dashboard',
    description: 'See your documents, open tasks, notes, today’s classes, upcoming deadlines, and quick links to every tool in one place.',
    tint: 'bg-slate-100 text-slate-600',
    to: '/app',
  },
  {
    icon: MessageSquareText,
    title: 'Chat with your documents',
    description: 'Upload a PDF and ask questions. NoteLoop finds the relevant passages and answers with sources from your own material.',
    tint: 'bg-sky-50 text-sky-600',
    to: '/app/documents',
  },
  {
    icon: Mic,
    title: 'AI voice tutor',
    description: 'Talk through your document with a live tutor. Hear spoken explanations, follow the transcript, and type whenever you prefer.',
    tint: 'bg-emerald-50 text-emerald-600',
    to: '/app/documents',
  },
  {
    icon: ClipboardCheck,
    title: 'Essay & email grader',
    description: 'Grade essays and emails against built-in IELTS, TOEFL, academic, and professional rubrics — or add custom rubrics from your instructors.',
    tint: 'bg-amber-50 text-amber-600',
    to: '/app/essays',
  },
  {
    icon: ListTodo,
    title: 'Assignment planner',
    description: 'Track deadlines, courses, and priorities so nothing slips through the cracks.',
    tint: 'bg-brand-50 text-brand-600',
    to: '/app/planner',
  },
  {
    icon: CalendarDays,
    title: 'Weekly timetable',
    description: 'See all your lectures, labs, and seminars at a glance, with today highlighted.',
    tint: 'bg-violet-50 text-violet-600',
    to: '/app/timetable',
  },
  {
    icon: NotebookPen,
    title: 'Study notes',
    description: 'Capture, pin, and search your notes across every subject — and save useful output from other tools directly into Notes.',
    tint: 'bg-rose-50 text-rose-600',
    to: '/app/notes',
  },
  {
    icon: Calculator,
    title: 'GPA calculator',
    description: 'Add your courses and grades by semester to see your GPA and cumulative CGPA update automatically.',
    tint: 'bg-teal-50 text-teal-600',
    to: '/app/gpa',
  },
  {
    icon: Layers3,
    title: 'Practice & focus',
    description: 'Generate flashcards and quizzes from your documents or notes, then protect study time with a task-linked focus timer.',
    tint: 'bg-indigo-50 text-indigo-600',
    to: '/app/practice',
  },
  {
    icon: AudioLines,
    title: 'Audio recap',
    description: 'Turn a document, note, or whiteboard photo into a short spoken summary you can play back and save to Notes.',
    tint: 'bg-cyan-50 text-cyan-600',
    to: '/app/audio-recap',
  },
  {
    icon: CalendarPlus,
    title: 'Syllabus to plan',
    description: 'Turn a syllabus or class schedule into Planner tasks and Timetable classes in one step — no retyping required.',
    tint: 'bg-fuchsia-50 text-fuchsia-600',
    to: '/app/syllabus',
  },
  {
    icon: Camera,
    title: 'Snap to solve',
    description: 'Photograph a problem, equation, diagram, or set of board notes and get a clear step-by-step explanation you can save to Notes.',
    tint: 'bg-orange-50 text-orange-600',
    to: '/app/snap-solve',
  },
];

const PIPELINE = [
  { icon: FileSearch, step: '1', title: 'Extract', text: 'Your PDF is parsed and split into meaningful chunks.' },
  { icon: BrainCircuit, step: '2', title: 'Index', text: 'Embeddings capture the meaning of every chunk for semantic search.' },
  { icon: Sparkles, step: '3', title: 'Answer', text: 'The most relevant context is used to generate your answer.' },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-ink-100 bg-white/80 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 md:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-emerald-700 text-white shadow-card">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-bold text-ink-900">NoteLoop</span>
          </div>
          <Link
            to="/signup"
            className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700"
          >
            Create account <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-brand-50/60 to-white" />
        <div className="relative mx-auto max-w-6xl px-4 py-12 text-center sm:py-16 md:px-6 md:py-28">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-700 shadow-sm animate-fade-in">
            <Sparkles className="h-3.5 w-3.5" /> AI-powered study companion
          </span>
          <h1 className="mx-auto mt-5 max-w-3xl font-display text-3xl font-bold leading-tight text-ink-900 animate-fade-up sm:text-4xl md:mt-6 md:text-6xl">
            Unlocking knowledge and empowering students with AI
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-ink-500 animate-fade-up md:text-lg">
            Chat with your PDFs by text or voice, revise with flashcards, quizzes, and audio recaps, turn photos and syllabi into plans, and keep every class, essay, and deadline organised — all in one place.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 animate-fade-up sm:flex-row">
            <Link
              to="/app/documents"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lift transition hover:bg-brand-700 sm:w-auto"
            >
              <MessageSquareText className="h-4 w-4" /> Start chatting with a PDF
            </Link>
            <Link
              to="/app/essays"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white px-6 py-3.5 text-sm font-semibold text-ink-700 shadow-sm transition hover:border-brand-300 hover:text-brand-700 sm:w-auto"
            >
              <ClipboardCheck className="h-4 w-4" /> Try essay grading
            </Link>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-4 py-16 md:px-6">
        <h2 className="text-center font-display text-3xl font-bold text-ink-900">Everything a student needs</h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-sm text-ink-500 md:text-base">
          Twelve everyday tools, designed to work together around your studies.
        </p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, description, tint, to }) => (
            <Link
              key={title}
              to={to}
              className="group flex flex-col rounded-2xl border border-ink-100 bg-white p-6 shadow-card transition hover:-translate-y-1 hover:border-brand-200 hover:shadow-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
            >
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${tint}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="mt-4 flex items-start justify-between gap-3">
                <h3 className="font-display text-lg font-semibold text-ink-900">{title}</h3>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink-500">{description}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-ink-50 py-16">
        <div className="mx-auto max-w-6xl px-4 md:px-6">
          <h2 className="text-center font-display text-3xl font-bold text-ink-900">How the document chat works</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {PIPELINE.map(({ icon: Icon, step, title, text }, i) => (
              <div key={step} className="relative rounded-2xl border border-ink-100 bg-white p-6 text-center shadow-card">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-emerald-700 text-white">
                  <Icon className="h-5 w-5" />
                </div>
                <p className="mt-4 text-xs font-bold uppercase tracking-widest text-brand-600">Step {step}</p>
                <h3 className="mt-1 font-display text-lg font-semibold text-ink-900">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-500">{text}</p>
                {i < PIPELINE.length - 1 && (
                  <ArrowRight className="absolute -right-4 top-1/2 hidden h-5 w-5 -translate-y-1/2 text-ink-300 md:block" />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-4xl px-4 py-14 text-center md:px-6 md:py-20">
        <h2 className="font-display text-2xl font-bold text-ink-900 sm:text-3xl">Ready to study smarter?</h2>
        <p className="mx-auto mt-3 max-w-lg text-sm text-ink-500 sm:text-base">
          Create an account to bring your documents, deadlines, notes, and revision tools together.
        </p>
        <Link
          to="/app"
          className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-8 py-3.5 text-sm font-semibold text-white shadow-lift transition hover:bg-brand-700 sm:w-auto"
        >
          Open NoteLoop <ArrowRight className="h-4 w-4" />
        </Link>
      </section>

      <footer className="border-t border-ink-100 py-8 text-center text-xs text-ink-400">
        NoteLoop — AI-powered learning for every student.
      </footer>
    </div>
  );
}
