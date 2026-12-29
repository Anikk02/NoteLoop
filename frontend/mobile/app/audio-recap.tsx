import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from 'expo-speech';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import FormattedAnswer from '@/components/FormattedAnswer';

type Source = { id: string; title: string; type: 'document' | 'note' };

async function postJson(path: string, body: unknown) {
  const response = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || 'Request failed.');
  return payload;
}

export default function AudioRecap() {
  const router = useRouter();
  const [sources, setSources] = useState<Source[]>([]);
  const [source, setSource] = useState<Source | null>(null);
  const [recapTitle, setRecapTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [saved, setSaved] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [docsRes, notesRes] = await Promise.all([
        apiFetch('/api/documents?order_by=created_at%3Adesc'),
        apiFetch('/api/notes?order_by=updated_at%3Adesc'),
      ]);
      const docs = await docsRes.json();
      const notes = await notesRes.json();
      const available: Source[] = [
        ...docs.map((item: { id: string; title: string }) => ({ id: item.id, title: item.title, type: 'document' as const })),
        ...notes.map((item: { id: string; title: string }) => ({ id: item.id, title: item.title, type: 'note' as const })),
      ];
      setSources(available);
      setSource((current) => available.find((item) => item.id === current?.id && item.type === current?.type) ?? available[0] ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load study sources.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
    return () => {
      void Speech.stop();
      setSpeaking(false);
    };
  }, [load]));

  const makeSummary = async () => {
    if (!source) return;
    setBusy(true);
    setError('');
    try {
      await Speech.stop();
      setSpeaking(false);
      const payload = await postJson('/api/study/summary', { source_type: source.type, source_id: source.id });
      setRecapTitle(payload.title || source.title);
      setSummary(payload.summary);
      setSaved(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create summary.');
    } finally {
      setBusy(false);
    }
  };

  const summarizeAsset = async (asset?: ImagePicker.ImagePickerAsset) => {
    if (!asset?.base64) return;
    setBusy(true);
    setError('');
    try {
      await Speech.stop();
      setSpeaking(false);
      const payload = await postJson('/api/study/summary-image', {
        image_base64: asset.base64,
        mime_type: asset.mimeType || 'image/jpeg',
      });
      setRecapTitle(payload.title || 'Photo recap');
      setSummary(payload.summary);
      setSaved(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create a recap from this photo.');
    } finally {
      setBusy(false);
    }
  };

  const takePhoto = async () => {
    setError('');
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Allow camera access in Profile → App permissions to scan a whiteboard or notes photo.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    if (result.canceled) return;
    await summarizeAsset(result.assets[0]);
  };

  const pickPhoto = async () => {
    setError('');
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    if (result.canceled) return;
    await summarizeAsset(result.assets[0]);
  };

  const saveToNotes = async () => {
    if (!summary) return;
    try {
      await postJson('/api/notes', {
        title: recapTitle || 'Audio recap',
        subject: 'Audio recap',
        content: summary,
        pinned: false,
      });
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this recap.');
    }
  };

  const toggleSpeech = async () => {
    if (speaking) {
      await Speech.stop();
      setSpeaking(false);
      return;
    }
    if (!summary.trim()) return;
    await Speech.stop();
    setSpeaking(true);
    Speech.speak(summary, {
      rate: 1.0,
      pitch: 1.0,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} accessibilityRole="button" style={styles.back}>
        <Text style={styles.backText}>‹  YOUR STUDY SPACE</Text>
      </Pressable>
      <Text style={styles.eyebrow}>LISTEN & REVIEW</Text>
      <Text style={styles.title}>Audio Recap</Text>
      <Text style={styles.subtitle}>Turn a document, note, or whiteboard photo into a short spoken summary at normal speed.</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Scan a photo</Text>
        <Text style={styles.helper}>Capture a whiteboard, slide, or page of notes to generate a spoken recap and save it to Notes.</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void takePhoto()} style={[styles.primaryButton, busy && styles.disabled]}>
            <Text style={styles.primaryText}>{busy ? 'Reading photo…' : '▧  Take a photo'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void pickPhoto()} style={[styles.secondaryButton, busy && styles.disabled]}>
            <Text style={styles.secondaryText}>Choose from gallery</Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.label}>OR PICK A STUDY SOURCE</Text>
      {loading && <ActivityIndicator color="#0f766e" style={styles.loader} />}
      {!loading && !sources.length && (
        <View style={styles.card}>
          <Text style={styles.helper}>No PDF/Word files or Notes yet. Scan a photo above, or upload a file in Study Chat.</Text>
        </View>
      )}
      {!loading && sources.length > 0 && (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sourceList}>
            {sources.map((item) => {
              const selected = source?.id === item.id && source?.type === item.type;
              return (
                <Pressable key={`${item.type}:${item.id}`} onPress={() => setSource(item)} style={[styles.sourceChip, selected && styles.sourceSelected]}>
                  <Text numberOfLines={1} style={[styles.sourceText, selected && styles.sourceTextSelected]}>
                    {item.type === 'document' ? 'DOC · ' : 'NOTE · '}{item.title}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>From selected source</Text>
            <Text style={styles.helper}>Creates a clear 1–2 minute spoken recap from the selected document or note.</Text>
            <Pressable accessibilityRole="button" disabled={busy || !source} onPress={() => void makeSummary()} style={[styles.primaryButton, (busy || !source) && styles.disabled]}>
              <Text style={styles.primaryText}>{busy ? 'Preparing recap…' : '♪  Make audio recap'}</Text>
            </Pressable>
          </View>
        </>
      )}

      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

      {!!summary && (
        <View style={styles.card}>
          <View style={styles.recapHeader}>
            <Text numberOfLines={2} style={[styles.cardTitle, { flex: 1 }]}>{recapTitle || 'Your recap'}</Text>
            <Pressable accessibilityRole="button" onPress={() => void toggleSpeech()} style={speaking ? styles.stopButton : styles.playButton}>
              <Text style={speaking ? styles.stopText : styles.playText}>{speaking ? '■  Stop' : '▶  Play'}</Text>
            </Pressable>
          </View>
          <FormattedAnswer text={summary} style={styles.summary} />
          <Pressable accessibilityRole="button" disabled={saved} onPress={() => void saveToNotes()} style={[styles.secondaryButton, saved && styles.savedButton]}>
            <Text style={[styles.secondaryText, saved && styles.savedText]}>{saved ? '✓  Saved to Notes' : 'Save recap to Notes'}</Text>
          </Pressable>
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
  eyebrow: { marginTop: 18, color: '#0284c7', letterSpacing: 1.6, fontSize: 9, fontWeight: '800' },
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
  recapHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  playButton: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: '#0f766e' },
  playText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  stopButton: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: '#fee2e2' },
  stopText: { color: '#b91c1c', fontSize: 12, fontWeight: '800' },
  summary: { color: '#334155', fontSize: 14, lineHeight: 22 },
  error: { padding: 12, marginTop: 12, borderRadius: 12, color: '#b33232', backgroundColor: '#fff0f0', fontSize: 12, lineHeight: 18 },
});
