import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { setAudioModeAsync } from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from 'expo-speech';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import FormattedAnswer from '@/components/FormattedAnswer';

type Source = { id: string; title: string; type: 'document' | 'note' };

function detectSpeechLocale(text: string, fallbackLocale: string): string {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (/[A-Za-z]/.test(text)) return 'en-US';
  return fallbackLocale;
}

function splitSpeechChunks(text: string, maxLen = 1500): string[] {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>|~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const sentences = cleaned.match(/[^.!?।\n]+[.!?।\n]*/g) ?? [cleaned];
  const chunks: string[] = [];
  let current = '';
  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (let i = 0; i < sentence.length; i += maxLen) {
        chunks.push(sentence.slice(i, i + maxLen));
      }
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxLen) {
      if (current) chunks.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function postJson(path: string, body: unknown) {
  const response = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || 'Request failed.');
  return payload;
}

export default function AudioRecap() {
  const router = useRouter();
  const { speechLocale, t } = useI18n();
  const [sources, setSources] = useState<Source[]>([]);
  const [source, setSource] = useState<Source | null>(null);
  const [recapTitle, setRecapTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [saved, setSaved] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const speechSessionRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [docsRes, notesRes] = await Promise.all([
        apiFetch('/api/documents?fields=id,title&order_by=created_at%3Adesc'),
        apiFetch('/api/notes?fields=id,title&order_by=updated_at%3Adesc'),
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
      speechSessionRef.current += 1;
      void Speech.stop();
      setSpeaking(false);
    };
  }, [load]));

  const stopSpeech = async () => {
    speechSessionRef.current += 1;
    await Speech.stop();
    setSpeaking(false);
  };

  const makeSummary = async () => {
    if (!source) return;
    setBusy(true);
    setError('');
    try {
      await stopSpeech();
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
      await stopSpeech();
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
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.55, base64: true });
    if (result.canceled) return;
    await summarizeAsset(result.assets[0]);
  };

  const pickPhoto = async () => {
    setError('');
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.55, base64: true });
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
      await stopSpeech();
      return;
    }
    const chunks = splitSpeechChunks(summary);
    if (!chunks.length) return;
    setError('');
    const sessionId = speechSessionRef.current + 1;
    speechSessionRef.current = sessionId;
    await Speech.stop();
    if (speechSessionRef.current !== sessionId) return;
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, shouldRouteThroughEarpiece: false }).catch(() => undefined);
    if (speechSessionRef.current !== sessionId) return;
    const targetLocale = detectSpeechLocale(summary, speechLocale);
    setSpeaking(true);

    const speakChunk = (index: number) => {
      if (speechSessionRef.current !== sessionId) return;
      if (index >= chunks.length) {
        setSpeaking(false);
        return;
      }
      Speech.speak(chunks[index], {
        language: targetLocale,
        rate: 1.0,
        pitch: 1.0,
        onDone: () => speakChunk(index + 1),
        onStopped: () => {
          if (speechSessionRef.current === sessionId) setSpeaking(false);
        },
        onError: () => {
          if (speechSessionRef.current !== sessionId) return;
          setSpeaking(false);
          setError(`Speech playback failed for ${targetLocale}. Check your device Text-to-Speech voice settings.`);
        },
      });
    };

    speakChunk(0);
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} accessibilityRole="button" style={styles.back}>
        <Text style={styles.backText}>{t('common.backSpace')}</Text>
      </Pressable>
      <Text style={styles.eyebrow}>{t('recap.eyebrow')}</Text>
      <Text style={styles.title}>{t('recap.title')}</Text>
      <Text style={styles.subtitle}>{t('recap.subtitle')}</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('recap.scanTitle')}</Text>
        <Text style={styles.helper}>{t('recap.scanBody')}</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void takePhoto()} style={[styles.primaryButton, busy && styles.disabled]}>
            <Text style={styles.primaryText}>{busy ? t('common.readingPhoto') : t('common.takePhoto')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void pickPhoto()} style={[styles.secondaryButton, busy && styles.disabled]}>
            <Text style={styles.secondaryText}>{t('common.chooseGallery')}</Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.label}>{t('recap.orSource')}</Text>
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
            <Text style={styles.cardTitle}>{t('recap.fromSource')}</Text>
            <Text style={styles.helper}>{t('recap.subtitle')}</Text>
            <Pressable accessibilityRole="button" disabled={busy || !source} onPress={() => void makeSummary()} style={[styles.primaryButton, (busy || !source) && styles.disabled]}>
              <Text style={styles.primaryText}>{busy ? t('recap.makingBtn') : t('recap.makeBtn')}</Text>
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
              <Text style={speaking ? styles.stopText : styles.playText}>{speaking ? t('recap.stop') : t('recap.play')}</Text>
            </Pressable>
          </View>
          <FormattedAnswer text={summary} style={styles.summary} />
          <Pressable accessibilityRole="button" disabled={saved} onPress={() => void saveToNotes()} style={[styles.secondaryButton, saved && styles.savedButton]}>
            <Text style={[styles.secondaryText, saved && styles.savedText]}>{saved ? t('common.savedToNotes') : t('recap.saveBtn')}</Text>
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
