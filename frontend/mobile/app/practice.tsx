import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from 'expo-speech';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiFetch } from '@/lib/api';

type Source = { id: string; title: string; type: 'document' | 'note' };
type Card = { id: string; front: string; back: string; due_at: string; interval_days: number };
type Question = { type: string; question: string; options?: string[]; answer: string; explanation: string };
type Quiz = { title: string; questions: Question[] };
type Task = { id: string; title: string; course: string; done: boolean };
type FocusSession = { task_id: string | null; duration_seconds: number; session_type: string };
type Extracted = { tasks?: { title: string; course?: string; due_date?: string | null; priority?: string }[]; classes?: { title: string; day: string; start_time: string; end_time: string; location?: string }[] };

async function postJson(path: string, body: unknown) {
  const response = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || 'Request failed.');
  return payload;
}

export default function Practice() {
  const router = useRouter();
  const [sources, setSources] = useState<Source[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [source, setSource] = useState<Source | null>(null);
  const [tab, setTab] = useState<'cards' | 'quiz' | 'focus'>('cards');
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
  const [minutes, setMinutes] = useState(25);
  const [remaining, setRemaining] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const deadline = useRef(0);
  const startedAt = useRef('');
  const [summary, setSummary] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [syllabus, setSyllabus] = useState<Extracted | null>(null);
  const [imageAnswer, setImageAnswer] = useState('');
  const [imageSaved, setImageSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const dueCards = useMemo(() => cards.filter((card) => new Date(card.due_at).getTime() <= Date.now()), [cards]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [docsRes, notesRes, tasksRes, sessionsRes] = await Promise.all([apiFetch('/api/documents?order_by=created_at%3Adesc'), apiFetch('/api/notes?order_by=updated_at%3Adesc'), apiFetch('/api/tasks?order_by=due_date%3Aasc'), apiFetch('/api/focus_sessions?order_by=completed_at%3Adesc')]);
      const docs = await docsRes.json(); const notes = await notesRes.json(); setTasks((await tasksRes.json()).filter((item: Task) => !item.done)); setFocusSessions(await sessionsRes.json());
      const available: Source[] = [...docs.map((item: { id: string; title: string }) => ({ id: item.id, title: item.title, type: 'document' as const })), ...notes.map((item: { id: string; title: string }) => ({ id: item.id, title: item.title, type: 'note' as const }))];
      setSources(available); setSource((current) => available.find((item) => item.id === current?.id && item.type === current?.type) ?? available[0] ?? null);
      setCards(await (await apiFetch('/api/flashcards?order_by=due_at%3Aasc')).json());
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load study tools.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); return () => { void Speech.stop(); setSpeaking(false); }; }, [load]));

  const toggleRecapSpeech = async () => {
    if (speaking) {
      await Speech.stop();
      setSpeaking(false);
      return;
    }
    if (!summary.trim()) return;
    await Speech.stop();
    setSpeaking(true);
    Speech.speak(summary, {
      rate: 0.8,
      pitch: 1.0,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setRemaining(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))), 500);
    return () => clearInterval(timer);
  }, [running]);
  useEffect(() => {
    if (!running || remaining !== 0) return;
    setRunning(false);
    void postJson('/api/study/sessions', { task_id: sessionType === 'focus' ? taskId || null : null, duration_seconds: minutes * 60, session_type: sessionType, started_at: startedAt.current, completed_at: new Date().toISOString() }).then(async () => { await Speech.stop(); Speech.speak(sessionType === 'focus' ? 'Focus session complete. Take a short break.' : 'Break complete. Ready for another focus session?', { rate: 0.8, pitch: 1.0 }); const response = await apiFetch('/api/focus_sessions?order_by=completed_at%3Adesc'); setFocusSessions(await response.json()); }).catch((reason) => setError(reason.message));
  }, [minutes, remaining, running, sessionType, taskId]);

  const generateCards = async () => { if (!source) return; setBusy(true); setError(''); try { setCards(await postJson('/api/study/flashcards', { source_type: source.type, source_id: source.id, count: 12 })); setCardIndex(0); setFlipped(false); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create flashcards.'); } finally { setBusy(false); } };
  const review = async (rating: number) => { const card = dueCards[cardIndex]; if (!card) return; try { const updated = await postJson(`/api/study/flashcards/${card.id}/review`, { rating }); setCards((previous) => previous.map((item) => item.id === card.id ? updated : item)); setCardIndex((value) => Math.min(value, Math.max(0, dueCards.length - 2))); setFlipped(false); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save review.'); } };
  const generateQuiz = async () => { if (!source) return; setBusy(true); setError(''); try { setQuiz(await postJson('/api/study/quiz', { source_type: source.type, source_id: source.id, count: 10 })); setQuizIndex(0); setChoice(''); setAnswered(false); setScore(0); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create quiz.'); } finally { setBusy(false); } };
  const checkAnswer = () => { if (!quiz || answered || !choice.trim()) return; if (choice.trim().toLowerCase() === quiz.questions[quizIndex].answer.trim().toLowerCase()) setScore((value) => value + 1); setAnswered(true); };
  const startTimer = () => { const starting = remaining <= 0 ? minutes * 60 : remaining; if (!startedAt.current || remaining <= 0 || remaining >= minutes * 60) startedAt.current = new Date().toISOString(); if (remaining <= 0) setRemaining(starting); deadline.current = Date.now() + starting * 1000; setRunning(true); };
  const pauseTimer = () => { setRemaining(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))); setRunning(false); };
  const makeSummary = async () => { if (!source) return; setBusy(true); setError(''); try { setSummary((await postJson('/api/study/summary', { source_type: source.type, source_id: source.id })).summary); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create summary.'); } finally { setBusy(false); } };
  const parseSyllabus = async () => { if (!source || source.type !== 'document') return; setBusy(true); setError(''); try { setSyllabus(await postJson('/api/study/syllabus', { source_type: 'document', source_id: source.id })); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not read syllabus.'); } finally { setBusy(false); } };
  const importSyllabus = async () => { if (!syllabus) return; setBusy(true); try { if (syllabus.tasks?.length) await postJson('/api/tasks', syllabus.tasks.map((item) => ({ title: item.title, course: item.course || '', due_date: item.due_date || null, priority: item.priority || 'medium', done: false }))); if (syllabus.classes?.length) await postJson('/api/schedule_events', syllabus.classes.map((item) => ({ ...item, location: item.location || '', color: 'emerald', reminder_minutes_before: null }))); setSyllabus(null); await load(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add syllabus items.'); } finally { setBusy(false); } };
  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) { setError('Allow camera access to snap a study problem.'); return; }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    if (result.canceled || !result.assets[0].base64) return;
    setBusy(true); setError('');
    try { setImageAnswer((await postJson('/api/study/solve-image', { image_base64: result.assets[0].base64, mime_type: result.assets[0].mimeType || 'image/jpeg' })).answer); setImageSaved(false); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not solve this image.'); }
    finally { setBusy(false); }
  };
  const saveImageAnswer = async () => { if (!imageAnswer) return; try { await postJson('/api/notes', { title: 'Photo study solution', subject: 'Study photo', content: imageAnswer, pinned: false }); setImageSaved(true); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this solution.'); } };

  const button = (label: string, action: () => void, primary = false, disabled = false, key?: string) => <Pressable key={key} accessibilityRole="button" disabled={disabled} onPress={action} style={[styles.button, primary && styles.primaryButton, disabled && styles.disabled]}><Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text></Pressable>;
  return <View style={styles.page}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} style={styles.back}><Text style={styles.backText}>‹  YOUR STUDY SPACE</Text></Pressable>
    <Text style={styles.eyebrow}>STUDY LAB</Text><Text style={styles.title}>Practice & focus</Text><Text style={styles.subtitle}>Revise what you know and protect time to study.</Text>
    <View style={styles.tabs}>{(['cards', 'quiz', 'focus'] as const).map((item) => <Pressable key={item} onPress={() => setTab(item)} style={[styles.tab, tab === item && styles.tabActive]}><Text style={[styles.tabText, tab === item && styles.tabTextActive]}>{item === 'cards' ? 'Flashcards' : item === 'quiz' ? 'Practice quiz' : 'Focus timer'}</Text></Pressable>)}</View>
    {tab !== 'focus' && <><Text style={styles.label}>STUDY SOURCE</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sourceList}>{sources.map((item) => <Pressable key={`${item.type}:${item.id}`} onPress={() => setSource(item)} style={[styles.sourceChip, source?.id === item.id && source?.type === item.type && styles.sourceSelected]}><Text numberOfLines={1} style={[styles.sourceText, source?.id === item.id && source?.type === item.type && styles.sourceTextSelected]}>{item.type === 'document' ? 'PDF · ' : 'NOTE · '}{item.title}</Text></Pressable>)}</ScrollView></>}
    {loading && <ActivityIndicator color="#0f766e" style={{ marginTop: 20 }} />}
    {!loading && tab === 'cards' && <View style={styles.panel}><Text style={styles.panelEyebrow}>SPACED REPETITION</Text><Text style={styles.panelTitle}>Flashcards</Text>{button(busy ? 'Creating cards…' : '✦  Generate 12 cards', () => void generateCards(), true, busy || !source)}{dueCards.length > 0 && <><Text style={styles.progress}>Due for review · {cardIndex + 1} of {dueCards.length}</Text><Pressable onPress={() => setFlipped((value) => !value)} style={styles.flipCard}><Text style={styles.cardHint}>{flipped ? 'ANSWER · TAP TO FLIP' : 'QUESTION · TAP TO FLIP'}</Text><Text style={styles.cardText}>{flipped ? dueCards[cardIndex]?.back : dueCards[cardIndex]?.front}</Text></Pressable>{flipped && <View style={styles.ratingRow}>{[['Again', 1], ['Hard', 3], ['Good', 4], ['Easy', 5]].map(([label, rating]) => <Pressable key={String(label)} onPress={() => void review(Number(rating))} style={styles.rating}><Text style={styles.ratingText}>{label}</Text></Pressable>)}</View>}</>}{cards.length > 0 && dueCards.length === 0 && <Text style={styles.success}>All caught up. Your cards are scheduled for later review.</Text>}{cards.length === 0 && <Text style={styles.helper}>Generate cards from a PDF or Note, then rate how well you remembered each answer.</Text>}</View>}
    {!loading && tab === 'quiz' && <View style={styles.panel}><Text style={styles.panelEyebrow}>RETRIEVAL PRACTICE</Text><Text style={styles.panelTitle}>Practice quiz</Text>{button(busy ? 'Creating quiz…' : '▶  Create a 10-question quiz', () => void generateQuiz(), true, busy || !source)}{quiz && (quizIndex >= quiz.questions.length ? <View style={styles.quizDone}><Text style={styles.panelTitle}>Quiz complete</Text><Text style={styles.helper}>You got {score} of {quiz.questions.length} correct.</Text>{button('Try another quiz', () => void generateQuiz())}</View> : <><Text style={styles.progress}>{quizIndex + 1} of {quiz.questions.length} · {quiz.title}</Text><Text style={styles.question}>{quiz.questions[quizIndex].question}</Text>{quiz.questions[quizIndex].options?.length ? quiz.questions[quizIndex].options?.map((option) => <Pressable key={option} disabled={answered} onPress={() => setChoice(option)} style={[styles.option, choice === option && styles.optionSelected, answered && option === quiz.questions[quizIndex].answer && styles.optionCorrect]}><Text style={styles.optionText}>{option}</Text></Pressable>) : <TextInput value={choice} editable={!answered} onChangeText={setChoice} placeholder="Type your answer" placeholderTextColor="#9aa7a1" style={styles.input} />}{answered && <View style={styles.explanation}><Text style={styles.answer}>Answer: {quiz.questions[quizIndex].answer}</Text><Text style={styles.explanationText}>{quiz.questions[quizIndex].explanation}</Text></View>}{button(answered ? (quizIndex + 1 === quiz.questions.length ? 'See score' : 'Next question') : 'Check answer', () => { if (answered) { setQuizIndex((value) => value + 1); setChoice(''); setAnswered(false); } else checkAnswer(); }, true, !choice.trim())}</>)}</View>}
    {!loading && tab === 'focus' && <View style={styles.panel}><Text style={styles.panelEyebrow}>TASK-LINKED POMODORO</Text><Text style={styles.panelTitle}>Focus timer</Text><View style={styles.timerActions}>{(['focus', 'break'] as const).map((kind) => button(kind === 'focus' ? 'Focus · 25 min' : 'Break · 5 min', () => { setSessionType(kind); const next = kind === 'focus' ? 25 : 5; setMinutes(next); setRemaining(next * 60); startedAt.current = ''; }, sessionType === kind, running, kind))}</View><Text style={styles.label}>PLANNER TASK</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sourceList}><Pressable disabled={sessionType === 'break'} onPress={() => setTaskId('')} style={[styles.sourceChip, !taskId && styles.sourceSelected]}><Text style={[styles.sourceText, !taskId && styles.sourceTextSelected]}>General study</Text></Pressable>{tasks.map((task) => <Pressable key={task.id} disabled={sessionType === 'break'} onPress={() => setTaskId(task.id)} style={[styles.sourceChip, taskId === task.id && styles.sourceSelected]}><Text style={[styles.sourceText, taskId === task.id && styles.sourceTextSelected]}>{task.title}</Text></Pressable>)}</ScrollView><View style={styles.timer}><Text style={styles.timerDigits}>{String(Math.floor(remaining / 60)).padStart(2, '0')}:{String(remaining % 60).padStart(2, '0')}</Text><Text style={styles.timerLabel}>{sessionType === 'focus' ? 'FOCUS TIME' : 'BREAK TIME'}</Text></View><View style={styles.durationRow}><Text style={styles.label}>MINUTES</Text><TextInput editable={!running} keyboardType="number-pad" value={String(minutes)} onChangeText={(value) => { const next = Math.max(1, Math.min(120, Number(value) || 1)); setMinutes(next); setRemaining(next * 60); }} style={styles.minuteInput} /></View><View style={styles.timerActions}>{button(running ? 'Ⅱ  Pause' : remaining > 0 && remaining < minutes * 60 ? '▶  Resume' : `▶  Start ${sessionType}`, () => running ? pauseTimer() : startTimer(), true)}{button('↺  Reset', () => { setRunning(false); setRemaining(minutes * 60); startedAt.current = ''; })}</View><Text style={styles.helper}>Completed focus sessions are saved against the selected Planner task.</Text>{taskId && <Text style={styles.focusLogged}>{Math.round(focusSessions.filter((item) => item.task_id === taskId && item.session_type === 'focus').reduce((sum, item) => sum + item.duration_seconds, 0) / 60)} minutes logged to this task</Text>}</View>}
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <View style={styles.extraPanel}><Text style={styles.panelTitle}>Audio recap</Text><Text style={styles.helper}>Make a short spoken summary from your selected source.</Text>{button(busy ? 'Preparing recap…' : '♪  Make audio recap', () => void makeSummary(), false, busy || !source)}{!!summary && <><Text style={styles.summary}>{summary}</Text>{button(speaking ? '■  Stop recap' : '▶  Play recap', () => void toggleRecapSpeech())}</>}</View>
    <View style={styles.extraPanel}><Text style={styles.panelTitle}>Syllabus to plan</Text><Text style={styles.helper}>Extract class times and deadlines, review them, then add to Planner and Timetable.</Text>{button(busy ? 'Reading syllabus…' : 'Extract syllabus dates', () => void parseSyllabus(), false, busy || source?.type !== 'document')}{syllabus && <><Text style={styles.summary}>{syllabus.tasks?.length ?? 0} tasks · {syllabus.classes?.length ?? 0} classes found</Text>{syllabus.tasks?.map((item, index) => <Text key={`task-${index}`} style={styles.summary}>• {item.title}{item.due_date ? ` · due ${item.due_date}` : ' · no date found'}</Text>)}{syllabus.classes?.map((item, index) => <Text key={`class-${index}`} style={styles.summary}>• {item.title} · {item.day} {item.start_time}–{item.end_time}</Text>)}{button('Add to Planner & Timetable', () => void importSyllabus(), true, busy)}</>}</View>
    <View style={styles.extraPanel}><Text style={styles.panelTitle}>Snap to solve</Text><Text style={styles.helper}>Photograph a handwritten problem, textbook diagram, or board notes.</Text>{button(busy ? 'Reading image…' : '▧  Take a photo', () => void takePhoto(), false, busy)}{!!imageAnswer && <><Text style={styles.summary}>{imageAnswer}</Text>{button(imageSaved ? 'Saved to Notes' : 'Save solution to Notes', () => void saveImageAnswer(), false, imageSaved)}</>}</View>
  </ScrollView></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb' }, content: { padding: 18, paddingBottom: 44 }, back: { alignSelf: 'flex-start', paddingVertical: 3 }, backText: { color: '#0f766e', fontWeight: '800', letterSpacing: 1, fontSize: 9 }, eyebrow: { marginTop: 20, color: '#11956f', letterSpacing: 1.7, fontSize: 9, fontWeight: '800' }, title: { color: '#152a22', fontSize: 26, fontWeight: '800', marginTop: 4 }, subtitle: { color: '#788881', fontSize: 11, marginTop: 3 }, tabs: { flexDirection: 'row', gap: 5, marginTop: 17, padding: 4, backgroundColor: '#fff', borderRadius: 13, borderWidth: 1, borderColor: '#e5ece8' }, tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 10 }, tabActive: { backgroundColor: '#0f766e' }, tabText: { color: '#728078', fontSize: 9, fontWeight: '800' }, tabTextActive: { color: '#fff' }, label: { color: '#7c8a83', fontSize: 8, fontWeight: '800', letterSpacing: 1, marginTop: 14, marginBottom: 6 }, sourceList: { gap: 6 }, sourceChip: { maxWidth: 230, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e9e5' }, sourceSelected: { backgroundColor: '#e5f5ee', borderColor: '#8cd0b1' }, sourceText: { color: '#63746b', fontSize: 9, fontWeight: '700' }, sourceTextSelected: { color: '#117553' }, panel: { marginTop: 12, padding: 15, borderRadius: 19, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5ece8' }, panelEyebrow: { color: '#0f9270', letterSpacing: 1.3, fontSize: 8, fontWeight: '800' }, panelTitle: { color: '#1a3027', fontSize: 17, fontWeight: '800', marginTop: 3 }, button: { minHeight: 41, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, marginTop: 10, borderRadius: 11, backgroundColor: '#f1f6f3', borderWidth: 1, borderColor: '#e0e9e4' }, primaryButton: { backgroundColor: '#0b9b70', borderColor: '#0b9b70' }, disabled: { opacity: 0.5 }, buttonText: { color: '#376151', fontSize: 10, fontWeight: '800' }, primaryText: { color: '#fff' }, helper: { color: '#84918b', fontSize: 10, lineHeight: 15, marginTop: 9 }, progress: { color: '#7e8b85', fontSize: 9, fontWeight: '700', marginTop: 15 }, flipCard: { minHeight: 164, justifyContent: 'center', alignItems: 'center', padding: 17, marginTop: 7, borderRadius: 16, borderWidth: 1, borderColor: '#cfe9dc', backgroundColor: '#f2fbf6' }, cardHint: { color: '#188560', fontSize: 8, fontWeight: '800', letterSpacing: 1 }, cardText: { color: '#243a30', textAlign: 'center', fontSize: 16, lineHeight: 24, fontWeight: '700', marginTop: 13 }, ratingRow: { flexDirection: 'row', gap: 5, marginTop: 8 }, rating: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#edf5f1' }, ratingText: { color: '#376151', fontSize: 9, fontWeight: '800' }, success: { color: '#188560', fontSize: 11, textAlign: 'center', marginTop: 18, lineHeight: 17 }, quizDone: { alignItems: 'center', marginTop: 20 }, question: { color: '#263a31', fontSize: 14, lineHeight: 20, fontWeight: '700', marginTop: 8 }, option: { padding: 11, marginTop: 7, borderRadius: 11, borderWidth: 1, borderColor: '#e2e9e5', backgroundColor: '#fff' }, optionSelected: { borderColor: '#45b78d', backgroundColor: '#f0faf5' }, optionCorrect: { borderColor: '#3daf7b', backgroundColor: '#e8f8ef' }, optionText: { color: '#41544a', fontSize: 10 }, input: { minHeight: 42, paddingHorizontal: 11, marginTop: 9, borderRadius: 11, borderWidth: 1, borderColor: '#dfe7e3', color: '#24372e', fontSize: 11 }, explanation: { padding: 10, marginTop: 9, borderRadius: 11, backgroundColor: '#f4f7f5' }, answer: { color: '#216b4e', fontSize: 10, fontWeight: '800' }, explanationText: { color: '#64746b', fontSize: 10, lineHeight: 15, marginTop: 4 }, timer: { width: 205, height: 205, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginTop: 20, borderRadius: 110, borderWidth: 10, borderColor: '#d9f0e5', backgroundColor: '#f0faf5' }, timerDigits: { color: '#19382c', fontSize: 42, fontWeight: '800', fontVariant: ['tabular-nums'] }, timerLabel: { color: '#188560', fontSize: 8, letterSpacing: 1.5, fontWeight: '800', marginTop: 4 }, durationRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, minuteInput: { width: 45, height: 36, textAlign: 'center', color: '#273b31', borderRadius: 9, backgroundColor: '#fff', borderWidth: 1, borderColor: '#dfe7e3', fontSize: 11 }, timerActions: { flexDirection: 'row', justifyContent: 'center', gap: 7, marginTop: 3 }, focusLogged: { color: '#13815d', fontSize: 10, fontWeight: '800', textAlign: 'center', marginTop: 8 }, extraPanel: { marginTop: 11, padding: 14, borderRadius: 17, borderWidth: 1, borderColor: '#e5ece8', backgroundColor: '#fff' }, summary: { color: '#53665b', fontSize: 10, lineHeight: 16, marginTop: 9 }, error: { padding: 10, marginTop: 9, borderRadius: 10, color: '#b33232', backgroundColor: '#fff0f0', fontSize: 10, lineHeight: 15 },
});
