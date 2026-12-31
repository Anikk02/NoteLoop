import { useState } from 'react';
import { CalendarDays, Pencil, Plus, Trash2, Loader2, MapPin } from 'lucide-react';
import { useApiQuery, insertRows, updateRow, deleteRow } from '@/lib/db';
import { WEEK_DAYS, type ScheduleEventRow, type WeekDay } from '@/lib/types';
import { formatTime } from '@/lib/utils';
import Modal from '@/components/Modal';
import EmptyState from '@/components/EmptyState';
import ConfirmDialog from '@/components/ConfirmDialog';

const COLORS = ['emerald', 'sky', 'violet', 'amber', 'rose'] as const;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
type ClassDay = WeekDay | 'all';

const EVENT_STYLES: Record<string, string> = {
  emerald: 'border-l-emerald-500 bg-emerald-50/60 hover:bg-emerald-50',
  sky: 'border-l-sky-500 bg-sky-50/60 hover:bg-sky-50',
  violet: 'border-l-violet-500 bg-violet-50/60 hover:bg-violet-50',
  amber: 'border-l-amber-500 bg-amber-50/60 hover:bg-amber-50',
  rose: 'border-l-rose-500 bg-rose-50/60 hover:bg-rose-50',
};

export default function TimetablePage() {
  const { data: events, loading, refetch } = useApiQuery<ScheduleEventRow>('schedule_events', '*', {
    column: 'start_time',
    ascending: true,
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState<ClassDay>('Monday');
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('10:00');
  const [location, setLocation] = useState('');
  const [color, setColor] = useState<string>('emerald');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ScheduleEventRow | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const todayName = WEEK_DAYS[(new Date().getDay() + 6) % 7];

  const openAdd = () => {
    setEditingId(null);
    setSaveError(null);
    setModalOpen(true);
  };

  const openEdit = (event: ScheduleEventRow) => {
    setEditingId(event.id);
    setTitle(event.title);
    setDay(event.day);
    setStart(event.start_time.slice(0, 5));
    setEnd(event.end_time.slice(0, 5));
    setLocation(event.location ?? '');
    setColor(event.color || 'emerald');
    setSaveError(null);
    setModalOpen(true);
  };

  const closeForm = () => {
    setModalOpen(false);
    setEditingId(null);
  };

  const handleAdd = async () => {
    if (!title.trim()) return;
    if (!TIME_PATTERN.test(start) || !TIME_PATTERN.test(end)) {
      setSaveError('Use valid 24-hour times.');
      return;
    }
    if (start === end) {
      setSaveError('End time must be different from start time.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    const payload = {
      title: title.trim(),
      start_time: start,
      end_time: end,
      location: location.trim(),
      color,
    };
    let error: string | null;
    if (editingId) {
      error = await updateRow('schedule_events', editingId, {
        ...payload,
        day: day === 'all' ? 'Monday' : day,
      });
    } else {
      const days = day === 'all' ? WEEK_DAYS : [day];
      ({ error } = await insertRows(
        'schedule_events',
        days.map((d) => ({ ...payload, day: d }))
      ));
    }
    setSaving(false);
    if (error) {
      setSaveError(error);
      return;
    }
    closeForm();
    setTitle('');
    setLocation('');
    await refetch();
  };

  const handleDelete = async (id: string) => {
    await deleteRow('schedule_events', id);
    await refetch();
  };

  return (
    <div className="animate-fade-up">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-500">
          {events?.length ?? 0} classes this week · today is <span className="font-semibold text-ink-800">{todayName}</span>
        </p>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" /> Add class
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-ink-400" />
        </div>
      ) : (events?.length ?? 0) === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Your timetable is empty"
          message="Add your lectures, labs and seminars to see your whole week at a glance."
          actionLabel="Add your first class"
          onAction={openAdd}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {WEEK_DAYS.map((d) => {
            const dayEvents = (events ?? []).filter((e) => e.day === d);
            const isToday = d === todayName;
            return (
              <div
                key={d}
                className={`rounded-2xl border p-3 ${
                  isToday ? 'border-brand-300 bg-brand-50/40 shadow-card' : 'border-ink-100 bg-white shadow-card'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className={`text-sm font-semibold ${isToday ? 'text-brand-700' : 'text-ink-900'}`}>{d}</p>
                  {isToday && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold text-white">TODAY</span>}
                </div>
                <div className="mt-3 space-y-2">
                  {dayEvents.length === 0 && (
                    <p className="rounded-lg border border-dashed border-ink-200 px-2 py-3 text-center text-xs text-ink-400">
                      Free day
                    </p>
                  )}
                  {dayEvents.map((ev) => (
                    <div
                      key={ev.id}
                      className={`group rounded-xl border-l-4 p-2.5 transition ${EVENT_STYLES[ev.color] ?? EVENT_STYLES.emerald}`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <p className="text-xs font-semibold leading-snug text-ink-900">{ev.title}</p>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <button
                            onClick={() => openEdit(ev)}
                            className="rounded p-0.5 text-ink-400 opacity-80 transition hover:text-brand-600 md:opacity-0 md:group-hover:opacity-100"
                            aria-label={`Edit ${ev.title}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(ev)}
                            className="rounded p-0.5 text-ink-400 opacity-80 transition hover:text-red-500 md:opacity-0 md:group-hover:opacity-100"
                            aria-label={`Delete ${ev.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-ink-600">
                        {formatTime(ev.start_time)} – {formatTime(ev.end_time)}
                      </p>
                      {ev.location && (
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-500">
                          <MapPin className="h-3 w-3" /> {ev.location}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={modalOpen} onClose={closeForm} title={editingId ? 'Edit class' : 'Add class'}>
        <div className="space-y-4">
          <div>
            <label className="label-base" htmlFor="event-title">Class name</label>
            <input id="event-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Organic Chemistry Lecture" className="input-base" autoFocus />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label-base" htmlFor="event-day">Day</label>
              <select id="event-day" value={day} onChange={(e) => setDay(e.target.value as ClassDay)} className="input-base">
                {!editingId && <option value="all">All days (Mon–Sun)</option>}
                {WEEK_DAYS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              {!editingId && day === 'all' && (
                <p className="mt-1 text-xs text-ink-500">Adds the same class to every day of the week.</p>
              )}
            </div>
            <div>
              <label className="label-base" htmlFor="event-color">Color</label>
              <div className="flex flex-wrap gap-2 pt-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`h-8 w-8 rounded-full transition ${EVENT_DOT[c]} ${color === c ? 'ring-2 ring-ink-800 ring-offset-2' : ''}`}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label-base" htmlFor="event-start">Starts</label>
              <input id="event-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} className="input-base" />
            </div>
            <div>
              <label className="label-base" htmlFor="event-end">Ends</label>
              <input id="event-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} className="input-base" />
            </div>
          </div>
          <div>
            <label className="label-base" htmlFor="event-location">Location</label>
            <input id="event-location" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Science Hall 204" className="input-base" />
          </div>
          {saveError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{saveError}</p>}
          <button
            onClick={() => void handleAdd()}
            disabled={!title.trim() || saving}
            className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40"
          >
            {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add class'}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && void handleDelete(deleteTarget.id)}
        title="Delete class?"
        message={`"${deleteTarget?.title}" on ${deleteTarget?.day} will be removed from your timetable.`}
      />
    </div>
  );
}

const EVENT_DOT: Record<string, string> = {
  emerald: 'bg-emerald-500',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
};
