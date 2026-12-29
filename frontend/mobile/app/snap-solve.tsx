import { useState } from 'react';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import FormattedAnswer from '@/components/FormattedAnswer';

async function postJson(path: string, body: unknown) {
  const response = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || 'Request failed.');
  return payload;
}

export default function SnapSolve() {
  const router = useRouter();
  const [imageAnswer, setImageAnswer] = useState('');
  const [imageSaved, setImageSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const solveAsset = async (asset?: ImagePicker.ImagePickerAsset) => {
    if (!asset?.base64) return;
    setBusy(true);
    setError('');
    try {
      const payload = await postJson('/api/study/solve-image', {
        image_base64: asset.base64,
        mime_type: asset.mimeType || 'image/jpeg',
      });
      setImageAnswer(payload.answer);
      setImageSaved(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not solve this image.');
    } finally {
      setBusy(false);
    }
  };

  const takePhoto = async () => {
    setError('');
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Allow camera access in Profile → App permissions to snap a study problem.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    if (result.canceled) return;
    await solveAsset(result.assets[0]);
  };

  const pickPhoto = async () => {
    setError('');
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true });
    if (result.canceled) return;
    await solveAsset(result.assets[0]);
  };

  const saveToNotes = async () => {
    if (!imageAnswer) return;
    try {
      await postJson('/api/notes', {
        title: 'Photo study solution',
        subject: 'Study photo',
        content: imageAnswer,
        pinned: false,
      });
      setImageSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this solution.');
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} accessibilityRole="button" style={styles.back}>
        <Text style={styles.backText}>‹  YOUR STUDY SPACE</Text>
      </Pressable>
      <Text style={styles.eyebrow}>VISUAL TUTOR</Text>
      <Text style={styles.title}>Snap to Solve</Text>
      <Text style={styles.subtitle}>Photograph a handwritten problem, textbook diagram, or board notes for a clean step-by-step explanation.</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Upload or capture an image</Text>
        <Text style={styles.helper}>Use clear lighting so equations and diagrams are easy to read.</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void takePhoto()} style={[styles.primaryButton, busy && styles.disabled]}>
            <Text style={styles.primaryText}>{busy ? 'Reading image…' : '▧  Take a photo'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void pickPhoto()} style={[styles.secondaryButton, busy && styles.disabled]}>
            <Text style={styles.secondaryText}>Choose from gallery</Text>
          </Pressable>
        </View>
        {busy && <ActivityIndicator color="#0f766e" style={styles.loader} />}
      </View>

      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

      {!!imageAnswer && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Step-by-step explanation</Text>
          <FormattedAnswer text={imageAnswer} style={styles.answer} />
          <Pressable accessibilityRole="button" disabled={imageSaved} onPress={() => void saveToNotes()} style={[styles.secondaryButton, imageSaved && styles.savedButton]}>
            <Text style={[styles.secondaryText, imageSaved && styles.savedText]}>{imageSaved ? '✓  Saved to Notes' : 'Save solution to Notes'}</Text>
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
  eyebrow: { marginTop: 18, color: '#15803d', letterSpacing: 1.6, fontSize: 9, fontWeight: '800' },
  title: { color: '#152a22', fontSize: 27, fontWeight: '800', marginTop: 4 },
  subtitle: { color: '#64748b', fontSize: 12, lineHeight: 18, marginTop: 4 },
  card: { marginTop: 16, padding: 16, borderRadius: 19, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5ece8', gap: 12 },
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
  loader: { marginTop: 4 },
  answer: { color: '#24352f', fontSize: 14, lineHeight: 22 },
  error: { padding: 12, marginTop: 12, borderRadius: 12, color: '#b33232', backgroundColor: '#fff0f0', fontSize: 12, lineHeight: 18 },
});
