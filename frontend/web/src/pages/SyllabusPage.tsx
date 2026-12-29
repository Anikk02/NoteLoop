import { useEffect, useState } from 'react';
import { CalendarPlus, Camera, Check, Loader2, Sparkles } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useApiQuery } from '@/lib/db';
import type { DocumentRow } from '@/lib/types';

type Extracted = {
  tasks?: { title: string; course?: string; due_date?: string | null; priority?: string }[];
  classes?: { title: string; day: string; start_time: string; end_time: string; location?: string }[];
};

async function postJson(path: string, body: unknown) {
  const response = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || 'Request failed.');
  return payload;
}

function formatExtractedNotes(syllabus: Extracted): string {
  const lines: string[] = [];
  if (syllabus.tasks?.length) {
    lines.push('Deadlines & Tasks:');
    for (const item of syllabus.tasks) {
      lines.push(`- ${item.title}${item.course ? ` (${item.course})` : ''}${item.due_date ? ` — due ${item.due_date}` : ''}`);
    }
  }
  if (syllabus.classes?.length) {
    if (lines.length) lines.push('');
    lines.push('Classes:');
    for (const item of syllabus.classes) {
      lines.push(`- ${item.title}: ${item.day} ${item.start_time}–${item.end_time}${item.location ? ` (${item.location})` : ''}`);
    }
  }
  return lines.join('\n');
}

export default function SyllabusPage() {
  const { data: docs } = useApiQuery<DocumentRow>('documents', 'id,title,content', { column: 'created_at', ascending: false });
  const [docId, setDocId] = useState('');
  const [syllabus, setSyllabus] = useState<Extracted | null>(null);
  const [noteSaved, setNoteSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    if (!docId && docs?.[0]) setDocId(docs[0].id);
  }, [docId, docs]);

  const extractSyllabus = async () => {
    if (!docId) return;
    setBusy(true);
    setError('');
    setStatusMessage('');
    setNoteSaved(false);
    try {
      setSyllabus(await postJson('/api/study/syllabus', { source_type: 'document', source_id: docId }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not read syllabus.');
    } finally {
      setBusy(false);
    }
  };

  const extractSyllabusImage = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError('');
    setStatusMessage('');
    setNoteSaved(false);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(new Error('Could not read this image.'));
        reader.readAsDataURL(file);
      });
      setSyllabus(await postJson('/api/study/syllabus-image', { image_base64: data, mime_type: file.type || 'image/jpeg' }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not read schedule from this image.');
    } finally {
      setBusy(false);
    }
  };

  const importSyllabus = async () => {
    if (!syllabus) return;
    setBusy(true);
    setError('');
    try {
      if (syllabus.tasks?.length) {
        await postJson('/api/tasks', syllabus.tasks.map((task) => ({
          title: task.title,
          course: task.course || '',
          due_date: task.due_date || null,
          priority: task.priority || 'medium',
          done: false,
        })));
      }
      if (syllabus.classes?.length) {
        await postJson('/api/schedule_events', syllabus.classes.map((item) => ({
          title: item.title,
          day: item.day,
          start_time: item.start_time,
          end_time: item.end_time,
          location: item.location || '',
          color: 'emerald',
          reminder_minutes_before: null,
        })));
      }
      const taskCount = syllabus.tasks?.length ?? 0;
      const classCount = syllabus.classes?.length ?? 0;
      setSyllabus(null);
      setStatusMessage(`Added ${taskCount} task(s) and ${classCount} class(es) to Planner & Timetable.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not add syllabus items.');
    } finally {
      setBusy(false);
    }
  };

  const saveToNotes = async () => {
    if (!syllabus) return;
    const content = formatExtractedNotes(syllabus);
    if (!content) return;
    try {
      await postJson('/api/notes', {
        title: 'Extracted class schedule',
        subject: 'Syllabus',
        content,
        pinned: false,
      });
      setNoteSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save details to Notes.');
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 animate-fade-up">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-violet-600">AUTO-ORGANIZE</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-ink-900">Syllabus to plan</h1>
        <p className="mt-1 text-sm text-ink-500">Scan a whiteboard, notice, or handout photo — or choose an uploaded syllabus — to import deadlines & classes.</p>
      </header>

      <section className="space-y-3 rounded-3xl border border-ink-100 bg-white p-6 shadow-card">
        <h2 className="text-base font-bold text-ink-900">Scan a photo</h2>
        <p className="text-xs text-ink-500">Capture a classroom whiteboard, timetable, or syllabus sheet to extract deadlines and classes.</p>
        <label className="button-primary w-fit cursor-pointer">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          {busy ? 'Reading image…' : 'Take or choose photo'}
          <input
            className="hidden"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => {
              void extractSyllabusImage(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </label>
      </section>

      <section className="space-y-4 rounded-3xl border border-ink-100 bg-white p-6 shadow-card">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-500">Or pick a syllabus document</label>
          <select value={docId} onChange={(event) => { setDocId(event.target.value); setStatusMessage(''); }} className="input-base">
            {(docs ?? []).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </div>
        <button onClick={() => void extractSyllabus()} disabled={busy || !docId} className="button-primary">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Read syllabus
        </button>
        {!!error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {!!statusMessage && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800">{statusMessage}</p>}
      </section>

      {syllabus && (
        <section className="space-y-4 rounded-3xl border border-ink-100 bg-white p-6 shadow-card">
          <h2 className="text-lg font-bold text-ink-900">
            Found {syllabus.tasks?.length ?? 0} tasks · {syllabus.classes?.length ?? 0} classes
          </h2>
          {(syllabus.tasks?.length ?? 0) > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Deadlines & tasks</p>
              <ul className="space-y-2 text-sm text-ink-700">
                {syllabus.tasks?.map((item, index) => (
                  <li key={`task-${index}`} className="rounded-xl border border-ink-100 bg-ink-50/70 px-4 py-2.5">
                    <p className="font-semibold text-ink-900">{item.title}</p>
                    <p className="text-xs text-ink-500">{item.course ? `${item.course} · ` : ''}{item.due_date ? `due ${item.due_date}` : 'no date found'}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(syllabus.classes?.length ?? 0) > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Classes</p>
              <ul className="space-y-2 text-sm text-ink-700">
                {syllabus.classes?.map((item, index) => (
                  <li key={`class-${index}`} className="rounded-xl border border-ink-100 bg-ink-50/70 px-4 py-2.5">
                    <p className="font-semibold text-ink-900">{item.title}</p>
                    <p className="text-xs text-ink-500">{item.day} · {item.start_time}–{item.end_time}{item.location ? ` · ${item.location}` : ''}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void importSyllabus()} disabled={busy || (!(syllabus.tasks?.length) && !(syllabus.classes?.length))} className="button-primary">
              <CalendarPlus className="h-4 w-4" /> Add to Planner & Timetable
            </button>
            <button onClick={() => void saveToNotes()} disabled={noteSaved || (!(syllabus.tasks?.length) && !(syllabus.classes?.length))} className="button-secondary">
              {noteSaved ? <><Check className="mr-1.5 inline h-4 w-4" />Saved to Notes</> : 'Save details to Notes'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
