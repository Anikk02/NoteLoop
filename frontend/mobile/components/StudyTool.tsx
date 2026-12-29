import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import FormattedAnswer from '@/components/FormattedAnswer';

type Kind = 'planner' | 'notes' | 'timetable';
type Row = Record<string, any>;
const config: Record<Kind, { title: string; table: string; label: string; placeholder: string }> = {
  planner: { title: 'Planner', table: 'tasks', label: 'Assignment', placeholder: 'What do you need to do?' },
  notes: { title: 'Notes', table: 'notes', label: 'Note', placeholder: 'Note title' },
  timetable: { title: 'Timetable', table: 'schedule_events', label: 'Class', placeholder: 'Class or study session' },
};

export function StudyTool({ kind }: { kind: Kind }) {
  const router = useRouter();
  const { t } = useI18n();
  const current = config[kind];
  const localizedTitle = kind === 'planner' ? t('tool.plannerTitle') : kind === 'notes' ? t('tool.notesTitle') : t('tool.timetableTitle');
  const addLabel = kind === 'planner' ? t('tool.addAssignment') : kind === 'notes' ? t('tool.addNote') : t('tool.addClass');
  const [rows, setRows] = useState<Row[]>([]);
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setError('');
    try { setRows(await (await apiFetch(`/api/${current.table}?order_by=created_at%3Adesc`)).json()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load this section.'); }
  }, [current.table]);
  useEffect(() => { void load(); }, [load]);

  const add = async () => {
    if (!title.trim() || busy) return;
    setBusy(true); setError('');
    try {
      let payload: Row;
      if (kind === 'planner') payload = { title: title.trim(), course: detail.trim(), priority: 'medium', done: false };
      else if (kind === 'notes') payload = { title: title.trim(), content: detail.trim(), subject: '' };
      else payload = { title: title.trim(), day: detail.trim() || 'Monday', start_time: '09:00:00', end_time: '10:00:00', location: '' };
      await apiFetch(`/api/${current.table}`, { method: 'POST', body: JSON.stringify(payload) });
      setTitle(''); setDetail(''); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save.'); }
    finally { setBusy(false); }
  };
  const toggleTask = async (row: Row) => {
    try { await apiFetch(`/api/tasks?id=${encodeURIComponent(row.id)}`, { method: 'PATCH', body: JSON.stringify({ done: !row.done }) }); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update task.'); }
  };

  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Text style={styles.back} onPress={() => router.canGoBack() ? router.back() : router.replace('/home')}>{t('common.backSpace')}</Text>
    <Text style={styles.title}>{localizedTitle}</Text>
    <View style={styles.form}><TextInput value={title} onChangeText={setTitle} placeholder={current.placeholder} placeholderTextColor="#94a3b8" style={styles.input} />
      <TextInput value={detail} onChangeText={setDetail} placeholder={kind === 'planner' ? 'Course (optional)' : kind === 'notes' ? 'Write a short note (optional)' : 'Day (example: Monday)'} placeholderTextColor="#94a3b8" style={[styles.input, styles.detail]} multiline={kind === 'notes'} />
      <Pressable accessibilityRole="button" disabled={!title.trim() || busy} onPress={() => void add()} style={[styles.button, (!title.trim() || busy) && styles.disabled]}><Text style={styles.buttonText}>{busy ? t('common.saving') : addLabel}</Text></Pressable>
    </View>
    {!!error && <Text style={styles.error}>{error}</Text>}
    {rows.map((row) => <Pressable key={row.id} onPress={kind === 'planner' ? () => void toggleTask(row) : undefined} style={styles.card}>
      <Text style={[styles.cardTitle, kind === 'planner' && row.done && styles.done]}>{kind === 'timetable' ? `${row.day} · ${String(row.start_time).slice(0, 5)}` : ''}{kind === 'timetable' ? '\n' : ''}{row.title}</Text>
      {!!(row.course || row.subject || row.location) && <Text style={styles.cardDetail}>{row.course || row.subject || row.location}</Text>}
      {kind === 'notes' && !!row.content && <View style={styles.noteBody}><FormattedAnswer text={String(row.content)} style={styles.cardDetail} /></View>}
      {kind === 'planner' && <Text style={styles.hint}>Tap to mark {row.done ? 'incomplete' : 'complete'}</Text>}
    </Pressable>)}
    {!rows.length && !error && <Text style={styles.empty}>Nothing here yet. Add your first {current.label.toLowerCase()} above.</Text>}
  </ScrollView>;
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: '#f5f7fb' }, content: { padding: 22, paddingTop: 20, paddingBottom: 42 }, back: { color: '#0f766e', fontSize: 11, letterSpacing: 1.5, fontWeight: '800' }, title: { color: '#10231f', fontSize: 28, fontWeight: '800', marginTop: 12, marginBottom: 16 }, form: { padding: 15, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e6ecef' }, input: { minHeight: 48, borderWidth: 1, borderColor: '#dce4e8', borderRadius: 12, paddingHorizontal: 13, color: '#10231f', fontSize: 15 }, detail: { marginTop: 9, paddingTop: 12, minHeight: 46 }, button: { minHeight: 45, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#0f766e', marginTop: 11 }, buttonText: { color: '#fff', fontWeight: '700' }, disabled: { opacity: 0.5 }, error: { color: '#b91c1c', marginTop: 12 }, card: { padding: 15, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e6ecef', borderRadius: 16, marginTop: 11 }, cardTitle: { color: '#10231f', fontSize: 16, lineHeight: 23, fontWeight: '700' }, cardDetail: { color: '#64748b', marginTop: 4, fontSize: 13, lineHeight: 19 }, noteBody: { marginTop: 6 }, hint: { color: '#0f766e', marginTop: 8, fontSize: 11, fontWeight: '700' }, done: { textDecorationLine: 'line-through', color: '#94a3b8' }, empty: { marginTop: 22, color: '#64748b', textAlign: 'center' } });
