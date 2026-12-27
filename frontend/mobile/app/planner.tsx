import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import { cancelEntityReminder, scheduleTaskReminder, syncReminders, type ReminderTask } from '@/lib/reminders';

type Task = ReminderTask & { course: string; due_date: string | null; priority: 'low' | 'medium' | 'high'; created_at: string };
type Filter = 'open' | 'urgent' | 'all' | 'done';
const PRIORITIES = ['low', 'medium', 'high'] as const;

function validDate(value: string) { return !value || /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T12:00:00`).getTime()); }
function formatDate(value: string | null) { if (!value) return 'No due date'; const date = new Date(`${value}T12:00:00`); return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }
function localDateTime(date: string, time: string) { return new Date(`${date}T${time}:00`).toISOString(); }

export default function Planner() {
  const router = useRouter();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('open');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [title, setTitle] = useState('');
  const [course, setCourse] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<Task['priority']>('medium');
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderDate, setReminderDate] = useState('');
  const [reminderTime, setReminderTime] = useState('09:00');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const loaded = await (await apiFetch('/api/tasks?order_by=due_date%3Aasc')).json() as Task[];
      setTasks(loaded);
      try {
        const classes = await (await apiFetch('/api/schedule_events')).json();
        await syncReminders(loaded, classes);
      } catch { /* task list remains available if local notifications are denied */ }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load assignments.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const openCount = tasks.filter((task) => !task.done).length;
  const doneCount = tasks.filter((task) => task.done).length;
  const overdueCount = tasks.filter((task) => !task.done && task.due_date && task.due_date < new Date().toISOString().slice(0, 10)).length;
  const filtered = useMemo(() => tasks.filter((task) => filter === 'all' || (filter === 'done' ? task.done : filter === 'urgent' ? !task.done && (task.priority === 'high' || (!!task.due_date && task.due_date < new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10))) : !task.done)), [tasks, filter]);

  const resetForm = () => { setTitle(''); setCourse(''); setDueDate(''); setPriority('medium'); setReminderEnabled(false); setReminderDate(''); setReminderTime('09:00'); setError(''); };
  const addTask = async () => {
    if (!title.trim()) { setError('Add a name for this assignment.'); return; }
    if (!validDate(dueDate) || (reminderEnabled && (!validDate(reminderDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)))) { setError('Enter dates as YYYY-MM-DD and time as HH:MM (24-hour).'); return; }
    setSaving(true); setError('');
    try {
      const reminderAt = reminderEnabled && reminderDate ? localDateTime(reminderDate, reminderTime) : null;
      const response = await apiFetch('/api/tasks', { method: 'POST', body: JSON.stringify({ title: title.trim(), course: course.trim(), due_date: dueDate || null, priority, done: false, reminder_at: reminderAt }) });
      const [created] = await response.json() as Task[];
      if (created) await scheduleTaskReminder(created);
      setModalOpen(false); resetForm(); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this assignment.'); }
    finally { setSaving(false); }
  };
  const toggleDone = async (task: Task) => {
    try { await apiFetch(`/api/tasks?id=${encodeURIComponent(task.id)}`, { method: 'PATCH', body: JSON.stringify({ done: !task.done }) }); if (!task.done) await cancelEntityReminder('task', task.id); setSelectedTask((current) => current?.id === task.id ? { ...current, done: !task.done } : current); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update assignment.'); }
  };
  const remove = async (task: Task) => { try { await apiFetch(`/api/tasks?id=${encodeURIComponent(task.id)}`, { method: 'DELETE' }); await cancelEntityReminder('task', task.id); await load(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not remove assignment.'); } };

  return <View style={styles.page}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} style={styles.back}><Text style={styles.backArrow}>‹</Text><Text style={styles.backLabel}>YOUR STUDY SPACE</Text></Pressable>
      <View style={styles.titleRow}><View style={styles.titleIcon}><Text style={styles.titleIconText}>✓</Text></View><View><Text style={styles.title}>Planner</Text><Text style={styles.subtitle}>Assignments, deadlines and priorities</Text></View></View>
      <View style={styles.stats}>{[[openCount, 'Open tasks', '#172d25'], [doneCount, 'Completed', '#14946b'], [overdueCount, 'Overdue', '#e34b4b']].map(([value, label, tone]) => <View key={String(label)} style={styles.statCard}><Text style={[styles.statValue, { color: String(tone) }]}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>)}</View>
      <View style={styles.controls}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>{(['open', 'urgent', 'all', 'done'] as Filter[]).map((item) => <Pressable key={item} onPress={() => setFilter(item)} style={[styles.filter, filter === item && styles.filterActive]}><Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item === 'urgent' ? 'Urgent' : item === 'all' ? 'All' : item === 'done' ? 'Done' : 'Open'}</Text></Pressable>)}</ScrollView><Pressable accessibilityRole="button" onPress={() => { resetForm(); setModalOpen(true); }} style={styles.addTop}><Text style={styles.addTopText}>＋  Add task</Text></Pressable></View>
      {!!error && !modalOpen && <Text style={styles.error}>{error}</Text>}
      {loading ? <ActivityIndicator color="#0f766e" style={{ marginTop: 36 }} /> : filtered.length === 0 ? <View style={styles.empty}><View style={styles.emptyIcon}><Text style={styles.emptyIconText}>☷</Text></View><Text style={styles.emptyTitle}>{filter === 'done' ? 'Nothing completed yet' : 'No tasks here'}</Text><Text style={styles.emptyBody}>Add an assignment, deadline or study goal to keep everything on track.</Text><Pressable onPress={() => { resetForm(); setModalOpen(true); }} style={styles.emptyButton}><Text style={styles.emptyButtonText}>Add your first task</Text></Pressable></View> : filtered.map((task) => {
        const overdue = !task.done && !!task.due_date && task.due_date < new Date().toISOString().slice(0, 10);
        return <Pressable key={task.id} accessibilityRole="button" accessibilityLabel={`View details for ${task.title}`} onPress={() => setSelectedTask(task)} style={({ pressed }) => [styles.taskCard, overdue && styles.overdueCard, pressed && styles.taskPressed]}>
          <Pressable accessibilityRole="checkbox" accessibilityLabel={task.done ? 'Mark task incomplete' : 'Mark task complete'} accessibilityState={{ checked: task.done }} onPress={(event) => { event.stopPropagation(); void toggleDone(task); }} style={[styles.check, task.done && styles.checked]}><Text style={styles.checkText}>{task.done ? '✓' : ''}</Text></Pressable>
          <View style={styles.taskCopy}><Text style={[styles.taskTitle, task.done && styles.taskDone]}>{task.title}</Text><View style={styles.taskMetaRow}>{!!task.course && <Text style={styles.taskMeta}>{task.course}</Text>}<Text style={[styles.taskMeta, overdue && styles.overdueText]}>{task.due_date ? `◷  ${formatDate(task.due_date)}` : 'No due date'}</Text>{!!task.reminder_at && <Text style={styles.reminderMeta}>• reminder set</Text>}</View></View>
          <View style={[styles.priority, task.priority === 'high' ? styles.high : task.priority === 'low' ? styles.low : styles.medium]}><Text style={[styles.priorityText, task.priority === 'high' ? styles.highText : task.priority === 'low' ? styles.lowText : styles.mediumText]}>{task.priority}</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${task.title}`} onPress={(event) => { event.stopPropagation(); void remove(task); }} style={styles.delete}><Text style={styles.deleteText}>×</Text></Pressable>
        </Pressable>;
      })}
    </ScrollView>
    <Modal transparent visible={selectedTask !== null} animationType="fade" onRequestClose={() => setSelectedTask(null)}>
      <View style={styles.modalBackdrop}><View style={styles.modalCard}><View style={styles.modalHeader}><View style={{ flex: 1 }}><Text style={styles.modalEyebrow}>ASSIGNMENT DETAILS</Text><Text numberOfLines={2} style={styles.modalTitle}>{selectedTask?.title}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close task details" onPress={() => setSelectedTask(null)}><Text style={styles.close}>×</Text></Pressable></View>{selectedTask && <ScrollView contentContainerStyle={styles.detailBody}>
        <View style={styles.detailTags}>{!!selectedTask.course && <Text style={styles.detailCourse}>{selectedTask.course}</Text>}<View style={[styles.priority, selectedTask.priority === 'high' ? styles.high : selectedTask.priority === 'low' ? styles.low : styles.medium]}><Text style={[styles.priorityText, selectedTask.priority === 'high' ? styles.highText : selectedTask.priority === 'low' ? styles.lowText : styles.mediumText]}>{selectedTask.priority} priority</Text></View><View style={[styles.statusPill, selectedTask.done && styles.statusDone]}><Text style={[styles.statusText, selectedTask.done && styles.statusDoneText]}>{selectedTask.done ? 'Completed' : 'Open'}</Text></View></View>
        <View style={styles.detailGrid}><View style={styles.detailItem}><Text style={styles.detailLabel}>DUE DATE</Text><Text style={styles.detailValue}>{formatDate(selectedTask.due_date)}</Text></View><View style={styles.detailItem}><Text style={styles.detailLabel}>REMINDER</Text><Text style={styles.detailValue}>{selectedTask.reminder_at ? new Date(selectedTask.reminder_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'No reminder set'}</Text></View></View>
        <Text style={styles.detailHint}>Tap the circle on the task card to quickly change its completion status.</Text>
        <View style={styles.detailActions}><Pressable onPress={() => void toggleDone(selectedTask)} style={styles.detailComplete}><Text style={styles.detailCompleteText}>{selectedTask.done ? 'Mark as open' : 'Mark as completed'}</Text></Pressable><Pressable onPress={() => void remove(selectedTask).then(() => setSelectedTask(null))} style={styles.detailDelete}><Text style={styles.detailDeleteText}>Delete task</Text></Pressable></View>
      </ScrollView>}</View></View>
    </Modal>
    <Modal transparent visible={modalOpen} animationType="fade" onRequestClose={() => setModalOpen(false)}>
      <View style={styles.modalBackdrop}><View style={styles.modalCard}><View style={styles.modalHeader}><Text style={styles.modalTitle}>Add task</Text><Pressable onPress={() => setModalOpen(false)}><Text style={styles.close}>×</Text></Pressable></View><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalBody}>
        <Text style={styles.label}>WHAT NEEDS DOING?</Text><TextInput autoFocus value={title} onChangeText={setTitle} placeholder="e.g. Finish physics problem set" placeholderTextColor="#9aa7a1" style={styles.input} />
        <View style={styles.twoColumns}><View style={styles.half}><Text style={styles.label}>COURSE</Text><TextInput value={course} onChangeText={setCourse} placeholder="e.g. PHYS 201" placeholderTextColor="#9aa7a1" style={styles.input} /></View><View style={styles.half}><Text style={styles.label}>DUE DATE</Text><TextInput value={dueDate} onChangeText={setDueDate} placeholder="YYYY-MM-DD" placeholderTextColor="#9aa7a1" style={styles.input} /></View></View>
        <Text style={styles.label}>PRIORITY</Text><View style={styles.priorityChoices}>{PRIORITIES.map((item) => <Pressable key={item} onPress={() => setPriority(item)} style={[styles.priorityChoice, priority === item && (item === 'high' ? styles.priorityHighSelected : item === 'low' ? styles.priorityLowSelected : styles.priorityMediumSelected)]}><Text style={[styles.choiceText, priority === item && styles.choiceSelected]}>{item}</Text></Pressable>)}</View>
        <View style={styles.reminderToggleRow}><View style={styles.reminderCopy}><Text style={styles.reminderTitle}>Assignment reminder</Text><Text style={styles.reminderHint}>A phone notification at the time you choose</Text></View><Pressable accessibilityRole="switch" accessibilityState={{ checked: reminderEnabled }} onPress={() => { setReminderEnabled((value) => !value); if (!reminderDate && dueDate) setReminderDate(dueDate); }} style={[styles.switch, reminderEnabled && styles.switchOn]}><View style={[styles.switchThumb, reminderEnabled && styles.switchThumbOn]} /></Pressable></View>
        {reminderEnabled && <View style={styles.twoColumns}><View style={styles.half}><Text style={styles.label}>REMIND DATE</Text><TextInput value={reminderDate} onChangeText={setReminderDate} placeholder="YYYY-MM-DD" placeholderTextColor="#9aa7a1" style={styles.input} /></View><View style={styles.half}><Text style={styles.label}>TIME</Text><TextInput value={reminderTime} onChangeText={setReminderTime} placeholder="09:00" keyboardType="numbers-and-punctuation" placeholderTextColor="#9aa7a1" style={styles.input} /></View></View>}
        {!!error && <Text style={styles.error}>{error}</Text>}<Pressable disabled={saving || !title.trim()} onPress={() => void addTask()} style={[styles.saveButton, (saving || !title.trim()) && styles.saveDisabled]}>{saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Add task</Text>}</Pressable>
      </ScrollView></View></View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb' }, content: { padding: 18, paddingBottom: 40 }, back: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7 }, backArrow: { color: '#0f766e', fontSize: 26, lineHeight: 29 }, backLabel: { color: '#71827a', fontSize: 9, letterSpacing: 1.2, fontWeight: '800' }, titleRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 17 }, titleIcon: { width: 45, height: 45, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#e0f5ed' }, titleIconText: { color: '#06976d', fontSize: 23, fontWeight: '900' }, title: { color: '#142a22', fontSize: 23, fontWeight: '800' }, subtitle: { color: '#82908a', fontSize: 11, marginTop: 2 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 17 }, statCard: { flex: 1, minHeight: 69, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8edef' }, statValue: { fontSize: 23, lineHeight: 26, fontWeight: '800' }, statLabel: { color: '#778680', fontSize: 9, marginTop: 2 }, controls: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 15, marginBottom: 8 }, filters: { flexDirection: 'row', alignItems: 'center', padding: 3, borderRadius: 12, borderWidth: 1, borderColor: '#e0e8e5', backgroundColor: '#fff' }, filter: { minHeight: 32, paddingHorizontal: 9, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, filterActive: { backgroundColor: '#0b9d70' }, filterText: { color: '#65736d', fontSize: 10, fontWeight: '700' }, filterTextActive: { color: '#fff' }, addTop: { minHeight: 38, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#069b6e' }, addTopText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  taskCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, marginTop: 8, backgroundColor: '#fff', borderRadius: 15, borderWidth: 1, borderColor: '#e7ecee' }, taskPressed: { backgroundColor: '#f4fbf7' }, overdueCard: { borderColor: '#f2bbbb' }, check: { width: 21, height: 21, borderRadius: 11, borderWidth: 2, borderColor: '#cbd6d1', alignItems: 'center', justifyContent: 'center' }, checked: { backgroundColor: '#15a477', borderColor: '#15a477' }, checkText: { color: '#fff', fontSize: 12, fontWeight: '900' }, taskCopy: { flex: 1 }, taskTitle: { color: '#20342b', fontSize: 12, fontWeight: '700' }, taskDone: { textDecorationLine: 'line-through', color: '#98a39e' }, taskMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 4 }, taskMeta: { color: '#89958f', fontSize: 9 }, overdueText: { color: '#d24444', fontWeight: '700' }, reminderMeta: { color: '#158262', fontSize: 8, fontWeight: '700' }, priority: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 9 }, high: { backgroundColor: '#fff0f0' }, medium: { backgroundColor: '#fff6e2' }, low: { backgroundColor: '#edf6ff' }, priorityText: { textTransform: 'capitalize', fontSize: 8, fontWeight: '800' }, highText: { color: '#d34747' }, mediumText: { color: '#a56b0c' }, lowText: { color: '#3577a7' }, delete: { width: 22, alignItems: 'center' }, deleteText: { color: '#a6b0ab', fontSize: 22 }, empty: { minHeight: 230, alignItems: 'center', justifyContent: 'center', padding: 22, marginTop: 12, borderRadius: 19, borderWidth: 1, borderStyle: 'dashed', borderColor: '#dce6e2', backgroundColor: '#fbfdfd' }, emptyIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#eafaf3', alignItems: 'center', justifyContent: 'center' }, emptyIconText: { color: '#0c9e70', fontSize: 27 }, emptyTitle: { color: '#15271f', fontSize: 16, fontWeight: '800', marginTop: 12 }, emptyBody: { maxWidth: 270, color: '#81908a', fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 5 }, emptyButton: { marginTop: 14, backgroundColor: '#079c70', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 11 }, emptyButtonText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 12, backgroundColor: 'rgba(20,34,29,0.48)' }, modalCard: { maxHeight: '94%', overflow: 'hidden', borderRadius: 20, backgroundColor: '#fff' }, modalHeader: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: '#eef1ef' }, modalTitle: { color: '#1b2b24', fontSize: 19, fontWeight: '800' }, close: { color: '#92a099', fontSize: 28, lineHeight: 30 }, modalBody: { padding: 16, paddingBottom: 18 }, label: { color: '#788a81', fontSize: 9, letterSpacing: 1.1, fontWeight: '800', marginBottom: 6 }, input: { minHeight: 45, borderRadius: 12, borderWidth: 1, borderColor: '#dfe7e3', paddingHorizontal: 12, color: '#24372e', fontSize: 12 }, twoColumns: { flexDirection: 'row', gap: 10, marginVertical: 12 }, half: { flex: 1 }, priorityChoices: { flexDirection: 'row', gap: 7, marginBottom: 14 }, priorityChoice: { flex: 1, minHeight: 39, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8e5', backgroundColor: '#fff' }, priorityHighSelected: { backgroundColor: '#fff0f0', borderColor: '#f2b2b2' }, priorityMediumSelected: { backgroundColor: '#fff8e9', borderColor: '#ebc66f' }, priorityLowSelected: { backgroundColor: '#f0f7ff', borderColor: '#a8d2f4' }, choiceText: { color: '#7a8982', fontSize: 11, textTransform: 'capitalize', fontWeight: '700' }, choiceSelected: { color: '#25362f' }, reminderToggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 11, borderRadius: 13, backgroundColor: '#f5faf8', marginBottom: 11 }, reminderCopy: { flex: 1, paddingRight: 8 }, reminderTitle: { color: '#33483e', fontSize: 11, fontWeight: '800' }, reminderHint: { color: '#92a098', fontSize: 9, marginTop: 3 }, switch: { width: 42, height: 25, padding: 3, borderRadius: 14, backgroundColor: '#c9d3cf', justifyContent: 'center' }, switchOn: { backgroundColor: '#119b70' }, switchThumb: { width: 19, height: 19, borderRadius: 10, backgroundColor: '#fff' }, switchThumbOn: { alignSelf: 'flex-end' }, error: { color: '#c53a3a', fontSize: 10, marginTop: 8 }, saveButton: { minHeight: 45, alignItems: 'center', justifyContent: 'center', backgroundColor: '#099d71', borderRadius: 12, marginTop: 14 }, saveDisabled: { opacity: 0.5 }, saveText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  modalEyebrow: { color: '#0f766e', fontSize: 8, letterSpacing: 1.3, fontWeight: '800', marginBottom: 3 }, detailBody: { padding: 17, paddingBottom: 20 }, detailTags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 }, detailCourse: { color: '#357ca3', backgroundColor: '#eaf6fb', borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5, fontSize: 10, fontWeight: '800' }, statusPill: { backgroundColor: '#fff5df', borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 }, statusText: { color: '#9c6918', fontSize: 9, fontWeight: '800' }, statusDone: { backgroundColor: '#e7f7ee' }, statusDoneText: { color: '#13815d' }, detailGrid: { gap: 9, marginTop: 17 }, detailItem: { padding: 12, borderRadius: 12, backgroundColor: '#f6f9f7' }, detailLabel: { color: '#82918a', fontSize: 8, letterSpacing: 1, fontWeight: '800' }, detailValue: { color: '#2c4036', fontSize: 12, fontWeight: '700', marginTop: 5 }, detailHint: { color: '#93a099', fontSize: 10, lineHeight: 15, marginTop: 12 }, detailActions: { flexDirection: 'row', gap: 8, marginTop: 17 }, detailComplete: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#eaf6f0' }, detailCompleteText: { color: '#137657', fontSize: 10, fontWeight: '800' }, detailDelete: { minHeight: 42, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#fff0f0' }, detailDeleteText: { color: '#c34343', fontSize: 10, fontWeight: '800' },
});
