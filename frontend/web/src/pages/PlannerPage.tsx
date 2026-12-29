import { useMemo, useState } from 'react';
import { ListTodo, Plus, Trash2, Loader2, CalendarClock } from 'lucide-react';
import { useApiQuery, insertRow, updateRow, deleteRow } from '@/lib/db';
import type { TaskRow } from '@/lib/types';
import { todayISO, relativeDay, isOverdue, isDueSoon } from '@/lib/utils';
import Modal from '@/components/Modal';
import EmptyState from '@/components/EmptyState';
import ConfirmDialog from '@/components/ConfirmDialog';

const PRIORITY_STYLES: Record<string, string> = {
  high: 'bg-red-50 text-red-600 ring-red-200',
  medium: 'bg-amber-50 text-amber-700 ring-amber-200',
  low: 'bg-sky-50 text-sky-700 ring-sky-200',
};

export default function PlannerPage() {
  const { data: tasks, loading, refetch } = useApiQuery<TaskRow>('tasks', '*', {
    column: 'due_date',
    ascending: true,
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [course, setCourse] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<TaskRow['priority']>('medium');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskRow | null>(null);
  const [filter, setFilter] = useState<'all' | 'open' | 'done'>('open');

  const filtered = useMemo(() => {
    if (!tasks) return [];
    if (filter === 'open') return tasks.filter((t) => !t.done);
    if (filter === 'done') return tasks.filter((t) => t.done);
    return tasks;
  }, [tasks, filter]);

  const openCount = tasks?.filter((t) => !t.done).length ?? 0;
  const doneCount = tasks?.filter((t) => t.done).length ?? 0;

  const handleAdd = async () => {
    if (!title.trim()) return;
    setSaving(true);
    setSaveError(null);
    const { error } = await insertRow('tasks', {
      title: title.trim(),
      course: course.trim(),
      due_date: dueDate || null,
      priority,
      done: false,
    });
    setSaving(false);
    if (error) {
      setSaveError(error);
      return;
    }
    setModalOpen(false);
    setTitle('');
    setCourse('');
    setDueDate('');
    setPriority('medium');
    await refetch();
  };

  const toggleDone = async (task: TaskRow) => {
    await updateRow('tasks', task.id, { done: !task.done });
    await refetch();
  };

  const handleDelete = async (id: string) => {
    await deleteRow('tasks', id);
    await refetch();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 animate-fade-up">
      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-2xl border border-ink-100 bg-white p-3 shadow-card sm:p-4">
          <p className="font-display text-xl font-bold text-ink-900 sm:text-2xl">{openCount}</p>
          <p className="text-[11px] font-medium text-ink-500 sm:text-xs">Open tasks</p>
        </div>
        <div className="rounded-2xl border border-ink-100 bg-white p-3 shadow-card sm:p-4">
          <p className="font-display text-xl font-bold text-emerald-600 sm:text-2xl">{doneCount}</p>
          <p className="text-[11px] font-medium text-ink-500 sm:text-xs">Completed</p>
        </div>
        <div className="rounded-2xl border border-ink-100 bg-white p-3 shadow-card sm:p-4">
          <p className="font-display text-xl font-bold text-red-500 sm:text-2xl">
            {tasks?.filter((t) => !t.done && isOverdue(t.due_date)).length ?? 0}
          </p>
          <p className="text-[11px] font-medium text-ink-500 sm:text-xs">Overdue</p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="flex overflow-x-auto rounded-xl border border-ink-200 bg-white p-1 shadow-sm">
          {(['open', 'overdue-view', 'all', 'done'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f === 'overdue-view' ? 'open' : f)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                filter === (f === 'overdue-view' ? 'open' : f)
                  ? 'bg-brand-600 text-white'
                  : 'text-ink-600 hover:bg-ink-50'
              }`}
            >
              {f === 'overdue-view' ? 'urgent' : f}
            </button>
          ))}
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98] sm:ml-auto sm:w-auto"
        >
          <Plus className="h-4 w-4" /> Add task
        </button>
      </div>

      {/* Task list */}
      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-ink-400" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title={filter === 'done' ? 'Nothing completed yet' : 'No tasks here'}
          message="Add an assignment, deadline or study goal to keep everything on track."
          actionLabel="Add your first task"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="space-y-2">
          {filtered.map((task) => {
            const overdue = !task.done && isOverdue(task.due_date);
            const soon = !task.done && isDueSoon(task.due_date);
            return (
              <div
                key={task.id}
                className={`group flex items-center gap-3 rounded-2xl border bg-white p-4 shadow-card transition hover:shadow-lift ${
                  overdue ? 'border-red-200' : 'border-ink-100'
                }`}
              >
                <button
                  onClick={() => void toggleDone(task)}
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                    task.done ? 'border-emerald-500 bg-emerald-500' : 'border-ink-300 hover:border-brand-500'
                  }`}
                  aria-label={task.done ? 'Mark as not done' : 'Mark as done'}
                >
                  {task.done && (
                    <svg className="h-3 w-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm font-medium ${task.done ? 'text-ink-400 line-through' : 'text-ink-900'}`}>
                    {task.title}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-500">
                    {task.course && <span>{task.course}</span>}
                    {task.due_date && (
                      <span className={`inline-flex items-center gap-1 ${overdue ? 'font-semibold text-red-500' : soon ? 'text-amber-600' : ''}`}>
                        <CalendarClock className="h-3 w-3" />
                        {relativeDay(task.due_date)}
                      </span>
                    )}
                  </div>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${PRIORITY_STYLES[task.priority]}`}>
                  {task.priority}
                </span>
                <button
                  onClick={() => setDeleteTarget(task)}
                  className="rounded-lg p-1.5 text-ink-400 opacity-80 transition hover:bg-red-50 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100"
                  aria-label={`Delete ${task.title}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Add task modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add task">
        <div className="space-y-4">
          <div>
            <label className="label-base" htmlFor="task-title">What needs doing?</label>
            <input
              id="task-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Finish physics problem set"
              className="input-base"
              autoFocus
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label-base" htmlFor="task-course">Course</label>
              <input
                id="task-course"
                value={course}
                onChange={(e) => setCourse(e.target.value)}
                placeholder="e.g. PHYS 201"
                className="input-base"
              />
            </div>
            <div>
              <label className="label-base" htmlFor="task-due">Due date</label>
              <input id="task-due" type="date" value={dueDate} min={todayISO()} onChange={(e) => setDueDate(e.target.value)} className="input-base" />
            </div>
          </div>
          <div>
            <label className="label-base" htmlFor="task-priority">Priority</label>
            <div className="flex gap-2">
              {(['low', 'medium', 'high'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriority(p)}
                  className={`flex-1 rounded-xl border px-3 py-2 text-sm font-medium capitalize transition ${
                    priority === p
                      ? p === 'high'
                        ? 'border-red-300 bg-red-50 text-red-600'
                        : p === 'medium'
                          ? 'border-amber-300 bg-amber-50 text-amber-700'
                          : 'border-sky-300 bg-sky-50 text-sky-700'
                      : 'border-ink-200 text-ink-500 hover:border-ink-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          {saveError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{saveError}</p>}
          <button
            onClick={() => void handleAdd()}
            disabled={!title.trim() || saving}
            className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Add task'}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && void handleDelete(deleteTarget.id)}
        title="Delete task?"
        message={`"${deleteTarget?.title}" will be permanently removed.`}
      />
    </div>
  );
}
