import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import { cancelEntityReminder, scheduleClassReminder, syncReminders, type ReminderClass } from '@/lib/reminders';

type Day = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
type ClassDay = Day | 'ALL';
type Event = ReminderClass & { end_time: string; color: string; created_at: string };
const DAYS: Day[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLORS = [
  { key: 'emerald', fill: '#12b981', tint: '#e8f8f1' }, { key: 'sky', fill: '#15a7e0', tint: '#e8f6fc' },
  { key: 'violet', fill: '#8b5cf6', tint: '#f1edff' }, { key: 'amber', fill: '#f59e0b', tint: '#fff6e5' }, { key: 'rose', fill: '#f43f5e', tint: '#fff0f2' },
];
const REMINDERS = [{ label: 'None', value: null }, { label: 'At start', value: 0 }, { label: '5 min', value: 5 }, { label: '10 min', value: 10 }, { label: '15 min', value: 15 }, { label: '30 min', value: 30 }];
function currentDay(): Day { return DAYS[(new Date().getDay() + 6) % 7]; }
function normalizeTime(value: string) { const parts = value.split(':'); return `${(parts[0] || '09').padStart(2, '0')}:${(parts[1] || '00').padStart(2, '0')}`; }
function timeLabel(value: string) { const [hour, minute] = value.split(':').map(Number); const d = new Date(); d.setHours(hour || 0, minute || 0, 0, 0); return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }

export default function Timetable() {
  const router = useRouter();
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [day, setDay] = useState<Day>(currentDay());
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [title, setTitle] = useState('');
  const [classDay, setClassDay] = useState<ClassDay>(currentDay());
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('10:00');
  const [location, setLocation] = useState('');
  const [color, setColor] = useState('emerald');
  const [reminder, setReminder] = useState<number | null>(10);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const loaded = await (await apiFetch('/api/schedule_events?order_by=start_time%3Aasc')).json() as Event[];
      setEvents(loaded);
      void (async () => {
        try {
          const tasks = await (await apiFetch('/api/tasks?fields=id,title,course,reminder_at,done')).json();
          await syncReminders(tasks, loaded);
        } catch { /* keep timetable available without reminders */ }
      })();
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load your timetable.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const selected = useMemo(() => events.filter((event) => event.day === day).sort((a, b) => a.start_time.localeCompare(b.start_time)), [events, day]);

  const reset = () => { setEditingId(null); setTitle(''); setClassDay(day); setStart('09:00'); setEnd('10:00'); setLocation(''); setColor('emerald'); setReminder(10); setError(''); };
  const closeForm = () => { setModalOpen(false); setEditingId(null); };
  const beginEdit = (event: Event) => {
    setEditingId(event.id); setTitle(event.title); setClassDay(event.day as Day); setStart(event.start_time.slice(0, 5)); setEnd(event.end_time.slice(0, 5));
    setLocation(event.location ?? ''); setColor(COLORS.some((item) => item.key === event.color) ? event.color : 'emerald'); setReminder(event.reminder_minutes_before ?? null); setError('');
    setSelectedEvent(null); setModalOpen(true);
  };
  const addClass = async () => {
    if (!title.trim()) { setError('Enter a class name.'); return; }
    const cleanStart = normalizeTime(start); const cleanEnd = normalizeTime(end);
    if (!TIME_PATTERN.test(cleanStart) || !TIME_PATTERN.test(cleanEnd) || cleanEnd === cleanStart) { setError('Use valid 24-hour times. End time can be after midnight (for example 23:30 to 01:00).'); return; }
    setSaving(true); setError('');
    try {
      const base = { title: title.trim(), start_time: cleanStart, end_time: cleanEnd, location: location.trim(), color, reminder_minutes_before: reminder };
      if (editingId) {
        const response = await apiFetch(`/api/schedule_events?id=${encodeURIComponent(editingId)}`, { method: 'PATCH', body: JSON.stringify({ ...base, day: classDay === 'ALL' ? day : classDay }) });
        if (!response.ok) { const payload = await response.json().catch(() => null); throw new Error(payload?.detail || 'Could not save this class.'); }
        const [updated] = await response.json() as Event[];
        if (!updated) throw new Error('Could not save this class.');
        setEvents((current) => current.map((item) => item.id === updated.id ? updated : item));
        setDay(updated.day as Day);
        void scheduleClassReminder(updated).catch(() => undefined);
      } else {
        const targetDays = classDay === 'ALL' ? DAYS : [classDay];
        const response = await apiFetch('/api/schedule_events', { method: 'POST', body: JSON.stringify(targetDays.map((targetDay) => ({ ...base, day: targetDay }))) });
        if (!response.ok) { const payload = await response.json().catch(() => null); throw new Error(payload?.detail || 'Could not save this class.'); }
        const created = await response.json() as Event[];
        setEvents((current) => [...current, ...created]);
        if (classDay !== 'ALL') setDay(classDay);
        void Promise.all(created.map((event) => scheduleClassReminder(event))).catch(() => undefined);
      }
      setModalOpen(false); reset();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this class.'); }
    finally { setSaving(false); }
  };
  const remove = async (event: Event) => {
    try {
      await apiFetch(`/api/schedule_events?id=${encodeURIComponent(event.id)}`, { method: 'DELETE' });
      setEvents((current) => current.filter((item) => item.id !== event.id));
      void cancelEntityReminder('class', event.id).catch(() => undefined);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not remove class.'); }
  };

  return <View style={styles.page}>
    <ScrollView contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} style={styles.back}><Text style={styles.backArrow}>‹</Text><Text style={styles.backLabel}>YOUR STUDY SPACE</Text></Pressable>
      <View style={styles.titleRow}><View style={styles.titleIcon}><Text style={styles.titleIconText}>◷</Text></View><View><Text style={styles.title}>Timetable</Text><Text style={styles.subtitle}>{events.length} classes this week · today is {currentDay()}</Text></View></View>
      <View style={styles.weekCard}><Text style={styles.weekEyebrow}>YOUR WEEK</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayList}>{DAYS.map((item) => { const isToday = item === currentDay(); const active = item === day; const count = events.filter((event) => event.day === item).length; return <Pressable key={item} onPress={() => setDay(item)} style={[styles.dayButton, active && styles.dayActive, isToday && !active && styles.dayToday]}><Text style={[styles.dayShort, active && styles.dayTextActive]}>{item.slice(0, 3)}</Text><Text style={[styles.dayCount, active && styles.dayCountActive]}>{count || '—'}</Text>{isToday && <View style={[styles.todayDot, active && styles.todayDotActive]} />}</Pressable>; })}</ScrollView><View style={styles.dayHeadingRow}><Text style={styles.selectedDay}>{day}</Text><Pressable accessibilityRole="button" onPress={() => { reset(); setClassDay(day); setModalOpen(true); }} style={styles.addButton}><Text style={styles.addButtonText}>＋ Add class</Text></Pressable></View></View>
      {!!error && !modalOpen && <Text style={styles.error}>{error}</Text>}
      {loading ? <ActivityIndicator color="#0f766e" style={{ marginTop: 32 }} /> : selected.length === 0 ? <View style={styles.empty}><View style={styles.emptyIcon}><Text style={styles.emptyIconText}>◷</Text></View><Text style={styles.emptyTitle}>A little room to breathe</Text><Text style={styles.emptyBody}>No classes on {day}. Add a lecture, lab or study session to build your week.</Text><Pressable onPress={() => { reset(); setClassDay(day); setModalOpen(true); }} style={styles.emptyButton}><Text style={styles.emptyButtonText}>Add a class</Text></Pressable></View> : <View style={styles.agenda}>{selected.map((event) => { const palette = COLORS.find((item) => item.key === event.color) ?? COLORS[0]; return <Pressable key={event.id} accessibilityRole="button" accessibilityLabel={`View details for ${event.title}`} onPress={() => setSelectedEvent(event)} style={({ pressed }) => [styles.eventCard, { borderLeftColor: palette.fill, backgroundColor: palette.tint }, pressed && styles.eventPressed]}><View style={styles.timeColumn}><Text style={styles.eventStart}>{timeLabel(event.start_time)}</Text><View style={[styles.timelineDot, { backgroundColor: palette.fill }]} /><Text style={styles.eventEnd}>{timeLabel(event.end_time)}</Text></View><View style={styles.eventCopy}><Text style={styles.eventTitle}>{event.title}</Text>{!!event.location && <Text style={styles.eventLocation}>⌖  {event.location}</Text>}{event.reminder_minutes_before != null && <View style={styles.reminderBadge}><Text style={styles.reminderBadgeText}>♧  {event.reminder_minutes_before === 0 ? 'Reminder at start' : `Reminder ${event.reminder_minutes_before} min before`}</Text></View>}</View><Pressable accessibilityRole="button" accessibilityLabel={`Delete ${event.title}`} onPress={(pressEvent) => { pressEvent.stopPropagation(); void remove(event); }} style={styles.delete}><Text style={styles.deleteText}>×</Text></Pressable></Pressable>; })}</View>}
      {!loading && events.length === 0 && <Text style={styles.note}>Your classes sync with NoteLoop on the web.</Text>}
    </ScrollView>
    <Modal transparent visible={selectedEvent !== null} animationType="fade" onRequestClose={() => setSelectedEvent(null)}><View style={styles.modalBackdrop}><View style={styles.modalCard}><View style={styles.modalHeader}><View style={{ flex: 1 }}><Text style={styles.detailEyebrow}>CLASS DETAILS</Text><Text numberOfLines={2} style={styles.modalTitle}>{selectedEvent?.title}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close class details" onPress={() => setSelectedEvent(null)}><Text style={styles.close}>×</Text></Pressable></View>{selectedEvent && <View style={styles.detailBody}><View style={styles.classDayTag}><Text style={styles.classDayText}>{selectedEvent.day}</Text></View><View style={styles.detailRow}><Text style={styles.detailLabel}>TIME</Text><Text style={styles.detailValue}>{timeLabel(selectedEvent.start_time)} – {timeLabel(selectedEvent.end_time)}</Text></View><View style={styles.detailRow}><Text style={styles.detailLabel}>LOCATION</Text><Text style={styles.detailValue}>{selectedEvent.location?.trim() || 'No location set'}</Text></View><View style={styles.detailRow}><Text style={styles.detailLabel}>REMINDER</Text><Text style={styles.detailValue}>{selectedEvent.reminder_minutes_before == null ? 'No reminder' : selectedEvent.reminder_minutes_before === 0 ? 'At class start' : `${selectedEvent.reminder_minutes_before} minutes before class`}</Text></View><View style={styles.detailRow}><Text style={styles.detailLabel}>COLOR</Text><View style={styles.colorDetail}><View style={[styles.colorSwatch, { backgroundColor: (COLORS.find((item) => item.key === selectedEvent.color) ?? COLORS[0]).fill }]} /><Text style={styles.detailValue}>{selectedEvent.color}</Text></View></View><Text style={styles.detailHint}>This class repeats every {selectedEvent.day}.</Text><View style={styles.detailActions}><Pressable accessibilityRole="button" onPress={() => beginEdit(selectedEvent)} style={styles.detailEdit}><Text style={styles.detailEditText}>Edit class</Text></Pressable><Pressable accessibilityRole="button" onPress={() => void remove(selectedEvent).then(() => setSelectedEvent(null))} style={styles.detailDelete}><Text style={styles.detailDeleteText}>Delete class</Text></Pressable></View></View>}</View></View></Modal>
    <Modal transparent visible={modalOpen} animationType="fade" onRequestClose={closeForm}><View style={styles.modalBackdrop}><View style={styles.modalCard}><View style={styles.modalHeader}><Text style={styles.modalTitle}>{editingId ? 'Edit class' : 'Add class'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close class form" onPress={closeForm}><Text style={styles.close}>×</Text></Pressable></View><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalBody}>
      <Text style={styles.label}>CLASS NAME</Text><TextInput autoFocus value={title} onChangeText={setTitle} placeholder="e.g. Organic Chemistry Lecture" placeholderTextColor="#9aa7a1" style={styles.input} />
      <View style={styles.twoColumns}><View style={styles.half}><Text style={styles.label}>DAY</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayChoices}>{!editingId && <Pressable accessibilityRole="button" accessibilityLabel="All days" onPress={() => setClassDay('ALL')} style={[styles.dayChoice, styles.allDaysChoice, classDay === 'ALL' && styles.dayChoiceActive]}><Text style={[styles.dayChoiceText, classDay === 'ALL' && styles.dayChoiceTextActive]}>All</Text></Pressable>}{DAYS.map((item) => <Pressable key={item} accessibilityRole="button" accessibilityLabel={item} onPress={() => setClassDay(item)} style={[styles.dayChoice, classDay === item && styles.dayChoiceActive]}><Text style={[styles.dayChoiceText, classDay === item && styles.dayChoiceTextActive]}>{item.slice(0, 3)}</Text></Pressable>)}</ScrollView></View><View style={styles.half}><Text style={styles.label}>COLOR</Text><View style={styles.colorChoices}>{COLORS.map((item) => <Pressable key={item.key} accessibilityRole="radio" accessibilityState={{ selected: color === item.key }} onPress={() => setColor(item.key)} style={[styles.colorDot, { backgroundColor: item.fill }, color === item.key && styles.colorSelected]} />)}</View></View></View>
      <View style={styles.twoColumns}><View style={styles.half}><Text style={styles.label}>STARTS (24-HOUR)</Text><TextInput value={start} onChangeText={setStart} placeholder="09:00" keyboardType="numbers-and-punctuation" placeholderTextColor="#9aa7a1" style={styles.input} /></View><View style={styles.half}><Text style={styles.label}>ENDS (24-HOUR)</Text><TextInput value={end} onChangeText={setEnd} placeholder="10:00" keyboardType="numbers-and-punctuation" placeholderTextColor="#9aa7a1" style={styles.input} /></View></View>
      <Text style={styles.label}>LOCATION</Text><TextInput value={location} onChangeText={setLocation} placeholder="e.g. Science Hall 204" placeholderTextColor="#9aa7a1" style={styles.input} />
      <Text style={[styles.label, { marginTop: 13 }]}>NOTIFY ME</Text><View style={styles.reminderChoices}>{REMINDERS.map((item) => <Pressable key={String(item.value)} onPress={() => setReminder(item.value)} style={[styles.reminderChoice, reminder === item.value && styles.reminderSelected]}><Text style={[styles.reminderChoiceText, reminder === item.value && styles.reminderTextSelected]}>{item.label}</Text></Pressable>)}</View><Text style={styles.reminderHelp}>{classDay === 'ALL' ? 'Adds this class to every day of the week and repeats daily.' : `Repeats weekly on ${classDay} at the selected time before class.`}</Text>
      {!!error && <Text style={styles.error}>{error}</Text>}<Pressable disabled={saving || !title.trim()} onPress={() => void addClass()} style={[styles.saveButton, (saving || !title.trim()) && styles.saveDisabled]}>{saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{editingId ? 'Save changes' : 'Add class'}</Text>}</Pressable>
    </ScrollView></View></View></Modal>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb' }, content: { padding: 18, paddingBottom: 40 }, back: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7 }, backArrow: { color: '#0f766e', fontSize: 26, lineHeight: 29 }, backLabel: { color: '#71827a', fontSize: 9, letterSpacing: 1.2, fontWeight: '800' }, titleRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 17 }, titleIcon: { width: 45, height: 45, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#eee8ff' }, titleIconText: { color: '#7955d7', fontSize: 23, fontWeight: '800' }, title: { color: '#142a22', fontSize: 23, fontWeight: '800' }, subtitle: { color: '#82908a', fontSize: 10, marginTop: 2 },
  weekCard: { marginTop: 16, padding: 13, borderRadius: 19, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e7ecee' }, weekEyebrow: { color: '#8c9993', fontSize: 8, fontWeight: '800', letterSpacing: 1.5 }, dayList: { gap: 6, paddingTop: 10, paddingBottom: 13 }, dayButton: { width: 40, height: 55, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#f5f8f6' }, dayActive: { backgroundColor: '#0f766e' }, dayToday: { borderWidth: 1, borderColor: '#54c99d' }, dayShort: { color: '#607169', fontSize: 9, fontWeight: '800' }, dayTextActive: { color: '#fff' }, dayCount: { color: '#99a59f', fontSize: 9, fontWeight: '700', marginTop: 4 }, dayCountActive: { color: '#d7f5e8' }, todayDot: { position: 'absolute', bottom: 3, width: 4, height: 4, borderRadius: 2, backgroundColor: '#12a779' }, todayDotActive: { backgroundColor: '#fff' }, dayHeadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#f0f3f1', paddingTop: 10 }, selectedDay: { color: '#1d332a', fontSize: 15, fontWeight: '800' }, addButton: { minHeight: 35, paddingHorizontal: 11, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#079c70' }, addButtonText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  agenda: { gap: 9, marginTop: 11 }, eventCard: { flexDirection: 'row', alignItems: 'stretch', borderLeftWidth: 4, borderRadius: 15, padding: 11 }, eventPressed: { opacity: 0.8 }, timeColumn: { width: 60, alignItems: 'flex-start', justifyContent: 'space-between', paddingVertical: 2 }, eventStart: { color: '#50675d', fontSize: 9, fontWeight: '800' }, eventEnd: { color: '#92a098', fontSize: 9 }, timelineDot: { width: 5, height: 5, borderRadius: 3, alignSelf: 'flex-end', marginRight: 6 }, eventCopy: { flex: 1, justifyContent: 'center' }, eventTitle: { color: '#25392f', fontSize: 12, fontWeight: '800' }, eventLocation: { color: '#77877f', fontSize: 9, marginTop: 4 }, reminderBadge: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.75)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4, marginTop: 7 }, reminderBadgeText: { color: '#4e7564', fontSize: 8, fontWeight: '700' }, delete: { width: 23, alignItems: 'center', justifyContent: 'center' }, deleteText: { color: '#93a099', fontSize: 21 }, empty: { minHeight: 220, alignItems: 'center', justifyContent: 'center', padding: 22, marginTop: 12, borderRadius: 19, borderWidth: 1, borderStyle: 'dashed', borderColor: '#dce6e2', backgroundColor: '#fbfdfd' }, emptyIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#f1edff', alignItems: 'center', justifyContent: 'center' }, emptyIconText: { color: '#7955d7', fontSize: 24 }, emptyTitle: { color: '#172920', fontSize: 15, fontWeight: '800', marginTop: 12 }, emptyBody: { maxWidth: 260, color: '#82908a', fontSize: 10, lineHeight: 16, textAlign: 'center', marginTop: 5 }, emptyButton: { marginTop: 13, paddingHorizontal: 15, paddingVertical: 9, backgroundColor: '#079c70', borderRadius: 10 }, emptyButtonText: { color: '#fff', fontWeight: '800', fontSize: 10 }, note: { color: '#9aa59f', textAlign: 'center', marginTop: 13, fontSize: 9 }, error: { color: '#bf3636', marginTop: 10, fontSize: 10 },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 12, backgroundColor: 'rgba(20,34,29,0.48)' }, modalCard: { maxHeight: '94%', overflow: 'hidden', borderRadius: 20, backgroundColor: '#fff' }, modalHeader: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: '#eef1ef' }, modalTitle: { color: '#1b2b24', fontSize: 19, fontWeight: '800' }, close: { color: '#92a099', fontSize: 28, lineHeight: 30 }, modalBody: { padding: 16, paddingBottom: 18 }, detailEyebrow: { color: '#0f766e', fontSize: 8, letterSpacing: 1.3, fontWeight: '800', marginBottom: 3 }, detailBody: { padding: 17, paddingBottom: 20 }, classDayTag: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9, backgroundColor: '#e7f7ef' }, classDayText: { color: '#137657', fontSize: 10, fontWeight: '800' }, detailRow: { padding: 12, borderRadius: 12, backgroundColor: '#f6f9f7', marginTop: 9 }, detailLabel: { color: '#82918a', fontSize: 8, letterSpacing: 1, fontWeight: '800' }, detailValue: { color: '#2c4036', fontSize: 12, fontWeight: '700', marginTop: 5 }, colorDetail: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 5 }, colorSwatch: { width: 14, height: 14, borderRadius: 7 }, detailHint: { color: '#93a099', fontSize: 10, marginTop: 13 }, detailActions: { flexDirection: 'row', gap: 8, marginTop: 17 }, detailEdit: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#e7f7ef' }, detailEditText: { color: '#137657', fontSize: 10, fontWeight: '800' }, detailDelete: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#fff0f0' }, detailDeleteText: { color: '#c34343', fontSize: 10, fontWeight: '800' }, label: { color: '#788a81', fontSize: 9, letterSpacing: 1.1, fontWeight: '800', marginBottom: 6 }, input: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: '#dfe7e3', paddingHorizontal: 12, color: '#24372e', fontSize: 12 }, twoColumns: { flexDirection: 'row', gap: 10, marginVertical: 11 }, half: { flex: 1 }, dayChoices: { gap: 4 }, dayChoice: { width: 29, height: 31, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#f0f4f2' }, allDaysChoice: { width: 34 }, dayChoiceActive: { backgroundColor: '#0f766e' }, dayChoiceText: { color: '#718078', fontSize: 8, fontWeight: '800' }, dayChoiceTextActive: { color: '#fff' }, colorChoices: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 1 }, colorDot: { width: 25, height: 25, borderRadius: 13 }, colorSelected: { borderWidth: 2, borderColor: '#29382f', transform: [{ scale: 1.12 }] }, reminderChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 }, reminderChoice: { minHeight: 31, justifyContent: 'center', paddingHorizontal: 9, borderRadius: 9, backgroundColor: '#f2f6f4', borderWidth: 1, borderColor: 'transparent' }, reminderSelected: { backgroundColor: '#e3f5ee', borderColor: '#7dc9a8' }, reminderChoiceText: { color: '#718078', fontSize: 9, fontWeight: '700' }, reminderTextSelected: { color: '#0e805e' }, reminderHelp: { color: '#94a099', fontSize: 9, marginTop: 5 }, saveButton: { minHeight: 45, alignItems: 'center', justifyContent: 'center', backgroundColor: '#099d71', borderRadius: 12, marginTop: 14 }, saveDisabled: { opacity: 0.5 }, saveText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
