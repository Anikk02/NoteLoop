import { useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, Camera, Check, ChevronLeft, ChevronRight, Clock3, Flame, Layers3, Loader2, Play, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useApiQuery } from '@/lib/db';
import type { DocumentRow, NoteRow, TaskRow } from '@/lib/types';

type Source = { id: string; title: string; type: 'document' | 'note' };
type Card = { id: string; front: string; back: string; due_at: string; interval_days: number };
type Question = { type: string; question: string; options?: string[]; answer: string; explanation: string };
type Quiz = { title: string; questions: Question[] };
type Extracted = { tasks?: { title: string; course?: string; due_date?: string | null; priority?: string }[]; classes?: { title: string; day: string; start_time: string; end_time: string; location?: string }[] };

async function postJson(path: string, body: unknown) {
  const response = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || 'Request failed.');
  return payload;
}

export default function PracticePage() {
  const { data: docs } = useApiQuery<DocumentRow>('documents', 'id,title,content', { column: 'created_at', ascending: false });
  const { data: notes } = useApiQuery<NoteRow>('notes', '*', { column: 'updated_at', ascending: false });
  const { data: tasks, refetch: refreshTasks } = useApiQuery<TaskRow>('tasks', '*', { column: 'due_date', ascending: true });
  const { data: focusSessions, refetch: refreshFocusSessions } = useApiQuery<{ task_id: string | null; duration_seconds: number; session_type: string }>('focus_sessions', '*', { column: 'completed_at', ascending: false });
  const [tab, setTab] = useState<'cards' | 'quiz' | 'focus'>('cards');
  const [sourceKey, setSourceKey] = useState('');
  const [cards, setCards] = useState<Card[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [quizIndex, setQuizIndex] = useState(0);
  const [choice, setChoice] = useState('');
  const [answered, setAnswered] = useState(false);
  const [score, setScore] = useState(0);
  const [taskId, setTaskId] = useState('');
  const [sessionType, setSessionType] = useState<'focus' | 'break'>('focus');
  const [focusSeconds, setFocusSeconds] = useState(25 * 60);
  const [remaining, setRemaining] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const startedAt = useRef('');
  const [summary, setSummary] = useState('');
  const [syllabus, setSyllabus] = useState<Extracted | null>(null);
  const [imageAnswer, setImageAnswer] = useState('');
  const [imageSaved, setImageSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sources = useMemo<Source[]>(() => [...(docs ?? []).map((d) => ({ id: d.id, title: d.title, type: 'document' as const })), ...(notes ?? []).map((n) => ({ id: n.id, title: n.title, type: 'note' as const }))], [docs, notes]);
  const source = sources.find((item) => `${item.type}:${item.id}` === sourceKey) ?? sources[0];
  const dueCards = cards.filter((card) => new Date(card.due_at).getTime() <= Date.now());

  useEffect(() => { if (!sourceKey && sources[0]) setSourceKey(`${sources[0].type}:${sources[0].id}`); }, [sourceKey, sources]);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  useEffect(() => {
    if (running && remaining === 0) {
      setRunning(false);
      void postJson('/api/study/sessions', { task_id: sessionType === 'focus' ? taskId || null : null, duration_seconds: focusSeconds, session_type: sessionType, started_at: startedAt.current, completed_at: new Date().toISOString() }).then(() => { void refreshTasks(); void refreshFocusSessions(); }).catch((reason) => setError(reason.message));
      if ('Notification' in window && Notification.permission === 'granted') new Notification('Focus session complete', { body: 'Nice work. Take a short break.' });
    }
  }, [focusSeconds, remaining, refreshFocusSessions, refreshTasks, running, sessionType, tab, taskId]);

  const generateCards = async () => {
    if (!source) return;
    setBusy(true); setError('');
    try { const generated = await postJson('/api/study/flashcards', { source_type: source.type, source_id: source.id, count: 12 }); setCards(generated); setCardIndex(0); setFlipped(false); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create flashcards.'); }
    finally { setBusy(false); }
  };
  const reviewCard = async (rating: number) => {
    const card = dueCards[cardIndex]; if (!card) return;
    try { const updated = await postJson(`/api/study/flashcards/${card.id}/review`, { rating }); setCards((previous) => previous.map((item) => item.id === card.id ? updated : item)); setCardIndex((index) => Math.min(index, Math.max(0, dueCards.length - 2))); setFlipped(false); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this review.'); }
  };
  const generateQuiz = async () => {
    if (!source) return;
    setBusy(true); setError('');
    try { setQuiz(await postJson('/api/study/quiz', { source_type: source.type, source_id: source.id, count: 10 })); setQuizIndex(0); setChoice(''); setAnswered(false); setScore(0); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create quiz.'); }
    finally { setBusy(false); }
  };
  const answerQuiz = () => { if (!quiz || answered || !choice) return; if (choice.trim().toLowerCase() === quiz.questions[quizIndex].answer.trim().toLowerCase()) setScore((value) => value + 1); setAnswered(true); };
  const nextQuestion = () => { if (!quiz) return; setQuizIndex((value) => value + 1); setChoice(''); setAnswered(false); };
  const startFocus = () => { if (!startedAt.current || remaining <= 0 || remaining >= focusSeconds) startedAt.current = new Date().toISOString(); if (remaining <= 0) setRemaining(focusSeconds); setRunning(true); setError(''); if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission(); };
  const runSummary = async () => { if (!source) return; setBusy(true); setError(''); try { const result = await postJson('/api/study/summary', { source_type: source.type, source_id: source.id }); setSummary(result.summary); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create summary.'); } finally { setBusy(false); } };
  const speakSummary = () => { if (!summary) return; window.speechSynthesis.cancel(); window.speechSynthesis.speak(new SpeechSynthesisUtterance(summary)); };
  const extractSyllabus = async () => { if (!source || source.type !== 'document') return; setBusy(true); setError(''); try { setSyllabus(await postJson('/api/study/syllabus', { source_type: 'document', source_id: source.id })); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not read syllabus.'); } finally { setBusy(false); } };
  const importSyllabus = async () => { if (!syllabus) return; setBusy(true); try { if (syllabus.tasks?.length) await postJson('/api/tasks', syllabus.tasks.map((task) => ({ title: task.title, course: task.course || '', due_date: task.due_date || null, priority: task.priority || 'medium', done: false }))); if (syllabus.classes?.length) await postJson('/api/schedule_events', syllabus.classes.map((item) => ({ title: item.title, day: item.day, start_time: item.start_time, end_time: item.end_time, location: item.location || '', color: 'emerald', reminder_minutes_before: null }))); await refreshTasks(); setSyllabus(null); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add syllabus items.'); } finally { setBusy(false); } };
  const solveImage = async (file?: File) => { if (!file) return; setBusy(true); setError(''); try { const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = () => reject(new Error('Could not read this image.')); reader.readAsDataURL(file); }); const result = await postJson('/api/study/solve-image', { image_base64: data, mime_type: file.type || 'image/jpeg' }); setImageAnswer(result.answer); setImageSaved(false); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not solve this image.'); } finally { setBusy(false); } };
  const saveImageAnswer = async () => { if (!imageAnswer) return; try { await postJson('/api/notes', { title: 'Photo study solution', subject: 'Study photo', content: imageAnswer, pinned: false }); setImageSaved(true); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this solution.'); } };

  return <div className="mx-auto max-w-5xl space-y-5 animate-fade-up">
    <header><p className="text-xs font-semibold uppercase tracking-[.2em] text-brand-600">STUDY LAB</p><h1 className="mt-1 font-display text-3xl font-bold text-ink-900">Practice & focus</h1><p className="mt-1 text-sm text-ink-500">Turn your materials into active recall, then protect time to study.</p></header>
    <div className="flex flex-wrap gap-2 rounded-2xl border border-ink-100 bg-white p-2">{([['cards', Layers3, 'Flashcards'], ['quiz', Sparkles, 'Practice quiz'], ['focus', Clock3, 'Focus timer']] as const).map(([key, Icon, label]) => <button key={key} onClick={() => setTab(key)} className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold ${tab === key ? 'bg-brand-600 text-white' : 'text-ink-600 hover:bg-ink-50'}`}><Icon className="h-4 w-4" />{label}</button>)}</div>
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <section className="min-h-[440px] rounded-3xl border border-ink-100 bg-white p-5 shadow-card md:p-7">
        {tab !== 'focus' && <div className="mb-5"><label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-500">Study source</label><select value={sourceKey} onChange={(event) => setSourceKey(event.target.value)} className="input-base">{sources.map((item) => <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>{item.type === 'document' ? 'PDF' : 'Note'} · {item.title}</option>)}</select></div>}
        {tab === 'cards' && <><div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-ink-400">SPACED REPETITION</p><h2 className="mt-1 text-xl font-bold text-ink-900">Flashcards</h2></div><button onClick={() => void generateCards()} disabled={busy || !source} className="button-primary">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Generate cards</button></div>{dueCards.length > 0 && <div className="mt-5"><p className="mb-2 text-xs text-ink-500">{dueCards.length} due for review · card {cardIndex + 1}</p><button onClick={() => setFlipped((value) => !value)} className="flex min-h-48 w-full flex-col items-center justify-center rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 to-white p-6 text-center"><span className="text-xs font-bold uppercase tracking-widest text-brand-600">{flipped ? 'ANSWER' : 'QUESTION'} · TAP TO FLIP</span><span className="mt-3 max-w-xl text-lg font-semibold text-ink-900">{flipped ? dueCards[cardIndex]?.back : dueCards[cardIndex]?.front}</span></button>{flipped && <div className="mt-3 flex flex-wrap justify-center gap-2">{[['Again', 1], ['Hard', 3], ['Good', 4], ['Easy', 5]].map(([label, rating]) => <button key={label} onClick={() => void reviewCard(Number(rating))} className="rounded-xl border border-ink-100 px-4 py-2 text-sm font-semibold hover:border-brand-300">{label}{label === 'Good' && dueCards[cardIndex] ? ` · ${Math.max(1, dueCards[cardIndex].interval_days || 1)}d+` : ''}</button>)}</div>}</div>}{cards.length > 0 && dueCards.length === 0 && <p className="mt-6 rounded-2xl bg-brand-50 p-5 text-center text-sm text-brand-800">All caught up. Your next review is scheduled.</p>}{cards.length === 0 && <p className="mt-10 text-center text-sm text-ink-400">Generate cards from a PDF or note to start reviewing.</p>}</>}
        {tab === 'quiz' && <><div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-ink-400">RETRIEVAL PRACTICE</p><h2 className="mt-1 text-xl font-bold text-ink-900">Practice quiz</h2></div><button onClick={() => void generateQuiz()} disabled={busy || !source} className="button-primary">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} New quiz</button></div>{quiz && (quizIndex >= quiz.questions.length ? <div className="mt-12 text-center"><div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-700"><Check className="h-8 w-8" /></div><h3 className="mt-4 text-2xl font-bold">Quiz complete</h3><p className="mt-1 text-ink-500">You got {score} of {quiz.questions.length} correct.</p><button onClick={() => void generateQuiz()} className="button-primary mt-5">Try another quiz</button></div> : <div className="mt-5"><div className="mb-3 flex justify-between text-xs text-ink-500"><span>{quiz.title}</span><span>{quizIndex + 1} / {quiz.questions.length}</span></div><h3 className="text-lg font-semibold text-ink-900">{quiz.questions[quizIndex].question}</h3>{quiz.questions[quizIndex].options?.length ? <div className="mt-4 space-y-2">{quiz.questions[quizIndex].options?.map((option) => <button key={option} onClick={() => !answered && setChoice(option)} className={`w-full rounded-xl border p-3 text-left text-sm ${choice === option ? 'border-brand-400 bg-brand-50' : 'border-ink-100 hover:border-brand-200'} ${answered && option === quiz.questions[quizIndex].answer ? 'border-emerald-400 bg-emerald-50' : ''}`}>{option}</button>)}</div> : <input disabled={answered} value={choice} onChange={(event) => setChoice(event.target.value)} className="input-base mt-3" placeholder="Your answer" />}{answered && <div className="mt-4 rounded-xl bg-ink-50 p-3 text-sm"><b>Answer: {quiz.questions[quizIndex].answer}</b><p className="mt-1 text-ink-600">{quiz.questions[quizIndex].explanation}</p></div>}<button disabled={!choice && !answered} onClick={() => answered ? nextQuestion() : answerQuiz()} className="button-primary mt-4">{answered ? 'Next question' : 'Check answer'} <ChevronRight className="h-4 w-4" /></button></div>)}</>}
        {tab === 'focus' && <div className="mx-auto max-w-md text-center"><p className="text-xs font-semibold uppercase tracking-wide text-ink-400">TASK-LINKED POMODORO</p><h2 className="mt-1 text-xl font-bold">Focus timer</h2><div className="mt-4 flex justify-center gap-2">{(['focus', 'break'] as const).map((kind) => <button key={kind} disabled={running} onClick={() => { setSessionType(kind); const value = kind === 'focus' ? 25 * 60 : 5 * 60; setFocusSeconds(value); setRemaining(value); }} className={`rounded-xl px-4 py-2 text-xs font-semibold capitalize ${sessionType === kind ? 'bg-brand-600 text-white' : 'border border-ink-200 text-ink-600'}`}>{kind === 'focus' ? 'Focus · 25 min' : 'Break · 5 min'}</button>)}</div><select value={taskId} disabled={sessionType === 'break'} onChange={(event) => setTaskId(event.target.value)} className="input-base mt-4 text-left"><option value="">General study session</option>{(tasks ?? []).filter((task) => !task.done).map((task) => <option key={task.id} value={task.id}>{task.title}{task.course ? ` · ${task.course}` : ''}</option>)}</select><div className="mx-auto mt-6 flex h-56 w-56 flex-col items-center justify-center rounded-full border-[10px] border-brand-100 bg-brand-50"><Flame className="h-6 w-6 text-brand-600" /><span className="mt-2 font-mono text-5xl font-bold text-ink-900">{String(Math.floor(remaining / 60)).padStart(2, '0')}:{String(remaining % 60).padStart(2, '0')}</span><span className="mt-1 text-xs font-semibold uppercase tracking-widest text-ink-500">{sessionType}</span></div><div className="mt-4 flex justify-center gap-2">{running ? <button onClick={() => setRunning(false)} className="button-primary"><span className="mr-2">Ⅱ</span>Pause</button> : <button onClick={startFocus} className="button-primary"><Play className="h-4 w-4" />{remaining > 0 && remaining < focusSeconds ? 'Resume' : `Start ${sessionType}`}</button>}<button onClick={() => { setRunning(false); setRemaining(focusSeconds); startedAt.current = ''; }} className="rounded-xl border border-ink-200 px-4 text-sm font-semibold"><RotateCcw className="mr-1 inline h-4 w-4" />Reset</button></div><p className="mt-4 text-xs text-ink-400">Completed focus sessions are logged to the selected Planner task.</p>{taskId && <p className="mt-2 text-xs font-semibold text-brand-700">{Math.round((focusSessions ?? []).filter((session) => session.task_id === taskId && session.session_type === 'focus').reduce((sum, session) => sum + session.duration_seconds, 0) / 60)} minutes logged to this task</p>}</div>}
        {!!error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </section>
      <aside className="space-y-3">
        <section className="rounded-2xl border border-ink-100 bg-white p-4"><h3 className="font-semibold">Audio recap</h3><p className="mt-1 text-xs text-ink-500">Get a short spoken summary of this source.</p><div className="mt-3 flex gap-2"><button onClick={() => void runSummary()} disabled={busy || !source} className="button-secondary flex-1">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <AudioLines className="h-4 w-4" />} Make recap</button><button onClick={speakSummary} disabled={!summary} className="rounded-xl border border-ink-200 px-3"><Volume2 className="h-4 w-4" /></button></div>{summary && <p className="mt-3 max-h-36 overflow-auto text-xs leading-relaxed text-ink-600">{summary}</p>}</section>
        <section className="rounded-2xl border border-ink-100 bg-white p-4"><h3 className="font-semibold">Syllabus to plan</h3><p className="mt-1 text-xs text-ink-500">Review extracted dates and classes before adding them.</p><button onClick={() => void extractSyllabus()} disabled={busy || source?.type !== 'document'} className="button-secondary mt-3 w-full">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Read syllabus</button>{syllabus && <><p className="mt-3 text-xs font-semibold text-ink-600">{syllabus.tasks?.length ?? 0} tasks · {syllabus.classes?.length ?? 0} classes found</p><ul className="mt-2 max-h-36 space-y-1 overflow-auto text-xs text-ink-600">{syllabus.tasks?.map((item, index) => <li key={`task-${index}`}>• {item.title}{item.due_date ? ` · due ${item.due_date}` : ' · no date found'}</li>)}{syllabus.classes?.map((item, index) => <li key={`class-${index}`}>• {item.title} · {item.day} {item.start_time}–{item.end_time}</li>)}</ul><button onClick={() => void importSyllabus()} disabled={busy} className="button-primary mt-2 w-full">Add to Planner & Timetable</button></>}</section>
        <section className="rounded-2xl border border-ink-100 bg-white p-4"><h3 className="font-semibold">Snap to solve</h3><p className="mt-1 text-xs text-ink-500">Choose a photo of a problem, diagram, or board notes.</p><label className="button-secondary mt-3 w-full cursor-pointer"><Camera className="h-4 w-4" /> Take or choose photo<input className="hidden" type="file" accept="image/*" capture="environment" onChange={(event) => { void solveImage(event.target.files?.[0]); event.target.value = ''; }} /></label>{imageAnswer && <><div className="mt-3 max-h-48 overflow-auto rounded-xl bg-ink-50 p-3 text-xs leading-relaxed">{imageAnswer}</div><button onClick={() => void saveImageAnswer()} disabled={imageSaved} className="button-secondary mt-2 w-full">{imageSaved ? 'Saved to Notes' : 'Save solution to Notes'}</button></>}</section>
      </aside>
    </div>
    <p className="flex items-center gap-2 text-xs text-ink-400"><ChevronLeft className="h-4 w-4" /> Reviews use spaced intervals and resurface cards when due.</p>
  </div>;
}
