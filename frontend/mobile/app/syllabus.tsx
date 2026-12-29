import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { apiFetch } from '@/lib/api';

type DocumentItem = { id: string; title: string };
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

export default function Syllabus() {
  const router = useRouter();
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const [syllabus, setSyllabus] = useState<Extracted | null>(null);
  const [noteSaved, setNoteSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const docs = await (await apiFetch('/api/documents?order_by=created_at%3Adesc')).json();
      const list = (Array.isArray(docs) ? docs : []) as DocumentItem[];
      setDocuments(list);
      setSelectedDoc((current) => list.find((item) => item.id === current?.id) ?? list[0] ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load documents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const parseSyllabus = async () => {
    if (!selectedDoc) return;
    setBusy(true);
    setError('');
    setStatusMessage('');
    setNoteSaved(false);
    try {
      setSyllabus(await postJson('/api/study/syllabus', { source_type: 'document', source_id: selectedDoc.id }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not read syllabus.');
    } finally {
      setBusy(false);
    }
  };

  const parseSyllabusAsset = async (asset?: ImagePicker.ImagePickerAsset) => {
    if (!asset?.base64) return;
    setBusy(true);
    setError('');
    setStatusMessage('');
    setNoteSaved(false);
    try {
      setSyllabus(await postJson('/api/study/syllabus-image', {
        image_base64: asset.base64,
        mime_type: asset.mimeType || 'image/jpeg',
      }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not read schedule from this photo.');
    } finally {
      setBusy(false);
    }
  };

  const takePhoto = async () => {
    setError('');
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Allow camera access in Profile → App permissions to scan a whiteboard or syllabus photo.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    if (result.canceled) return;
    await parseSyllabusAsset(result.assets[0]);
  };

  const pickPhoto = async () => {
    setError('');
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    if (result.canceled) return;
    await parseSyllabusAsset(result.assets[0]);
  };

  const importSyllabus = async () => {
    if (!syllabus) return;
    setBusy(true);
    setError('');
    try {
      if (syllabus.tasks?.length) {
        await postJson('/api/tasks', syllabus.tasks.map((item) => ({
          title: item.title,
          course: item.course || '',
          due_date: item.due_date || null,
          priority: item.priority || 'medium',
          done: false,
        })));
      }
      if (syllabus.classes?.length) {
        await postJson('/api/schedule_events', syllabus.classes.map((item) => ({
          ...item,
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
        title: selectedDoc ? `Schedule · ${selectedDoc.title}` : 'Extracted class schedule',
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
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} accessibilityRole="button" style={styles.back}>
        <Text style={styles.backText}>‹  YOUR STUDY SPACE</Text>
      </Pressable>
      <Text style={styles.eyebrow}>AUTO-ORGANIZE</Text>
      <Text style={styles.title}>Syllabus to Plan</Text>
      <Text style={styles.subtitle}>Scan a whiteboard, notice, or handout photo — or choose an uploaded syllabus — to import deadlines & classes.</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Scan a photo</Text>
        <Text style={styles.helper}>Capture a classroom whiteboard, timetable, or syllabus sheet to extract deadlines and classes.</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void takePhoto()} style={[styles.primaryButton, busy && styles.disabled]}>
            <Text style={styles.primaryText}>{busy ? 'Reading photo…' : '▧  Take a photo'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void pickPhoto()} style={[styles.secondaryButton, busy && styles.disabled]}>
            <Text style={styles.secondaryText}>Choose from gallery</Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.label}>OR PICK A SYLLABUS DOCUMENT</Text>
      {loading && <ActivityIndicator color="#0f766e" style={styles.loader} />}
      {!loading && !documents.length && (
        <View style={styles.card}>
          <Text style={styles.helper}>No uploaded PDF/Word documents yet. Scan a photo above, or upload a syllabus in Study Chat.</Text>
          <Pressable onPress={() => router.push('/study-chat')} style={styles.secondaryButton}>
            <Text style={styles.secondaryText}>Open Study Chat</Text>
          </Pressable>
        </View>
      )}
      {!loading && documents.length > 0 && (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sourceList}>
            {documents.map((item) => {
              const selected = selectedDoc?.id === item.id;
              return (
                <Pressable key={item.id} onPress={() => { setSelectedDoc(item); setStatusMessage(''); }} style={[styles.sourceChip, selected && styles.sourceSelected]}>
                  <Text numberOfLines={1} style={[styles.sourceText, selected && styles.sourceTextSelected]}>{item.title}</Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>From selected document</Text>
            <Text style={styles.helper}>Only explicitly stated assignments, exams, and recurring classes will be extracted.</Text>
            <Pressable accessibilityRole="button" disabled={busy || !selectedDoc} onPress={() => void parseSyllabus()} style={[styles.primaryButton, (busy || !selectedDoc) && styles.disabled]}>
              <Text style={styles.primaryText}>{busy ? 'Reading syllabus…' : '☍  Extract syllabus dates'}</Text>
            </Pressable>
          </View>
        </>
      )}

      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {!!statusMessage && <Text style={styles.success}>{statusMessage}</Text>}

      {syllabus && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Found {syllabus.tasks?.length ?? 0} tasks · {syllabus.classes?.length ?? 0} classes</Text>
          {(syllabus.tasks?.length ?? 0) > 0 && (
            <View style={styles.group}>
              <Text style={styles.groupHeading}>Deadlines & tasks</Text>
              {syllabus.tasks?.map((item, index) => (
                <View key={`task-${index}`} style={styles.item}>
                  <Text style={styles.itemTitle}>{item.title}</Text>
                  <Text style={styles.itemMeta}>{item.course ? `${item.course} · ` : ''}{item.due_date ? `due ${item.due_date}` : 'no date found'}</Text>
                </View>
              ))}
            </View>
          )}
          {(syllabus.classes?.length ?? 0) > 0 && (
            <View style={styles.group}>
              <Text style={styles.groupHeading}>Classes</Text>
              {syllabus.classes?.map((item, index) => (
                <View key={`class-${index}`} style={styles.item}>
                  <Text style={styles.itemTitle}>{item.title}</Text>
                  <Text style={styles.itemMeta}>{item.day} · {item.start_time}–{item.end_time}{item.location ? ` · ${item.location}` : ''}</Text>
                </View>
              ))}
            </View>
          )}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" disabled={busy || (!(syllabus.tasks?.length) && !(syllabus.classes?.length))} onPress={() => void importSyllabus()} style={[styles.primaryButton, busy && styles.disabled]}>
              <Text style={styles.primaryText}>{busy ? 'Adding…' : 'Add to Planner & Timetable'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={noteSaved || (!(syllabus.tasks?.length) && !(syllabus.classes?.length))} onPress={() => void saveToNotes()} style={[styles.secondaryButton, noteSaved && styles.savedButton]}>
              <Text style={[styles.secondaryText, noteSaved && styles.savedText]}>{noteSaved ? '✓  Saved to Notes' : 'Save details to Notes'}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb' },
  content: { padding: 20, paddingBottom: 44 },
  back: { alignSelf: 'flex-start', paddingVertical: 4 },
  backText: { color: '#0f766e', fontWeight: '800', letterSpacing: 1, fontSize: 10 },
  eyebrow: { marginTop: 18, color: '#7c3aed', letterSpacing: 1.6, fontSize: 9, fontWeight: '800' },
  title: { color: '#152a22', fontSize: 27, fontWeight: '800', marginTop: 4 },
  subtitle: { color: '#64748b', fontSize: 12, lineHeight: 18, marginTop: 4 },
  label: { color: '#7c8a83', fontSize: 9, fontWeight: '800', letterSpacing: 1, marginTop: 20, marginBottom: 8 },
  loader: { marginTop: 16 },
  sourceList: { gap: 8, paddingBottom: 4 },
  sourceChip: { maxWidth: 240, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e9e5' },
  sourceSelected: { backgroundColor: '#e5f5ee', borderColor: '#8cd0b1' },
  sourceText: { color: '#63746b', fontSize: 11, fontWeight: '700' },
  sourceTextSelected: { color: '#117553' },
  card: { marginTop: 14, padding: 16, borderRadius: 19, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5ece8', gap: 10 },
  cardTitle: { color: '#1a3027', fontSize: 16, fontWeight: '800' },
  helper: { color: '#64748b', fontSize: 12, lineHeight: 18 },
  actions: { gap: 8 },
  primaryButton: { minHeight: 46, borderRadius: 12, backgroundColor: '#0f766e', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  primaryText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  secondaryButton: { minHeight: 44, borderRadius: 12, backgroundColor: '#f1f6f3', borderWidth: 1, borderColor: '#d9e7e0', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  secondaryText: { color: '#0f766e', fontSize: 12, fontWeight: '800' },
  savedButton: { backgroundColor: '#e5f5ee', borderColor: '#8cd0b1' },
  savedText: { color: '#117553' },
  disabled: { opacity: 0.5 },
  group: { gap: 6, marginTop: 4 },
  groupHeading: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: '#64748b', textTransform: 'uppercase' },
  item: { padding: 10, borderRadius: 11, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0' },
  itemTitle: { color: '#18332a', fontSize: 13, fontWeight: '700' },
  itemMeta: { color: '#64748b', fontSize: 11, marginTop: 2 },
  error: { padding: 12, marginTop: 12, borderRadius: 12, color: '#b33232', backgroundColor: '#fff0f0', fontSize: 12, lineHeight: 18 },
  success: { padding: 12, marginTop: 12, borderRadius: 12, color: '#117553', backgroundColor: '#e5f5ee', fontSize: 12, fontWeight: '700' },
});
