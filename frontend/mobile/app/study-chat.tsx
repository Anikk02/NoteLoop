import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { apiFetch, uploadStudyFile } from '@/lib/api';

type DocumentRow = { id: string; title: string; filename: string; size: number };

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function resolveUploadFile(name?: string, mimeType?: string) {
  const cleanName = (name || 'document').trim() || 'document';
  const normalizedMime = (mimeType || '').toLowerCase();
  if (/\.(pdf|docx)$/i.test(cleanName)) return { filename: cleanName, mimeType: normalizedMime || (cleanName.toLowerCase().endsWith('.docx') ? DOCX_MIME : 'application/pdf') };
  if (/\.doc$/i.test(cleanName) || normalizedMime === 'application/msword') {
    throw new Error('Legacy .doc files are not supported. Save the file as .docx or .pdf and try again.');
  }
  if (normalizedMime === 'application/pdf' || normalizedMime === 'application/x-pdf') {
    return { filename: `${cleanName}.pdf`, mimeType: 'application/pdf' };
  }
  if (normalizedMime === DOCX_MIME) {
    return { filename: `${cleanName}.docx`, mimeType: DOCX_MIME };
  }
  throw new Error('Choose a PDF or Word .docx file.');
}

export default function StudyChat() {
  const router = useRouter();
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setDocuments(await (await apiFetch('/api/documents?order_by=created_at%3Adesc')).json()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load documents.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const uploadFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/x-pdf', DOCX_MIME],
        copyToCacheDirectory: true, multiple: false,
      });
      if (result.canceled) return;
      const file = result.assets[0];
      const { filename, mimeType } = resolveUploadFile(file.name, file.mimeType);
      if (file.size && file.size > 25 * 1024 * 1024) throw new Error('Files must be 25 MB or smaller.');
      setUploading(true);
      setError('');
      await uploadStudyFile(file.uri, filename, mimeType);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not upload this document.');
    } finally {
      setUploading(false);
    }
  };

  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} accessibilityRole="button" style={styles.backButton}><Text style={styles.back}>‹</Text><Text style={styles.backLabel}>YOUR STUDY SPACE</Text></Pressable>
    <View style={styles.titleRow}><View style={styles.titleMark}><Text style={styles.titleMarkText}>✦</Text></View><View style={{ flex: 1 }}><Text style={styles.title}>Study Chat</Text><Text style={styles.subtitle}>Your documents, ready to explore.</Text></View></View>
    <View style={styles.intro}><Text style={styles.introTitle}>Learn your way</Text><Text style={styles.introBody}>Chat by text for focused answers, or switch to voice when you want to talk it through.</Text></View>
    <Pressable accessibilityRole="button" accessibilityLabel="Upload a document" disabled={uploading} onPress={() => void uploadFile()} style={({ pressed }) => [styles.uploadButton, (pressed || uploading) && styles.pressed]}><Text style={styles.uploadIcon}>{uploading ? '…' : '↑'}</Text><Text style={styles.uploadLabel}>{uploading ? 'Uploading document…' : 'Upload PDF or Word document'}</Text></Pressable>
    <View style={styles.sectionRow}><Text style={styles.sectionTitle}>Your documents</Text><Text style={styles.count}>{documents.length}</Text></View>
    {loading && <ActivityIndicator color="#0f766e" style={styles.loader} />}
    {!!error && <Text style={styles.error}>{error}</Text>}
    {!loading && !documents.length && !error && <View style={styles.empty}><View style={styles.emptyMark}><Text style={styles.emptyMarkText}>▤</Text></View><Text style={styles.emptyTitle}>No study documents yet</Text><Text style={styles.emptyBody}>Upload a text-based PDF or Word (.docx) document to start chatting about it.</Text><Pressable onPress={() => void load()} style={styles.button}><Text style={styles.buttonText}>Refresh documents</Text></Pressable></View>}
    {documents.map((document) => <View key={document.id} style={styles.card}>
      <View style={styles.documentTop}><View style={styles.docIcon}><Text style={styles.docIconText}>▤</Text></View><View style={{ flex: 1 }}><Text numberOfLines={2} style={styles.docTitle}>{document.title}</Text><Text style={styles.meta}>{document.filename} · {(document.size / 1024).toFixed(0)} KB</Text></View></View>
      <View style={styles.actions}><Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: document.id } })} style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}><Text style={styles.textButtonLabel}>Text chat</Text></Pressable><Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/tutor/[id]', params: { id: document.id } })} style={({ pressed }) => [styles.voiceButton, pressed && styles.pressed]}><Text style={styles.voiceButtonIcon}>◉</Text><Text style={styles.voiceButtonLabel}>Voice tutor</Text></Pressable></View>
    </View>)}
  </ScrollView>;
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: '#f5f7fb' }, content: { padding: 20, paddingTop: 18, paddingBottom: 40 }, backButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8 }, back: { color: '#0f766e', fontSize: 26, lineHeight: 28, fontWeight: '600' }, backLabel: { color: '#64748b', letterSpacing: 1.2, fontSize: 10, fontWeight: '800' }, titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 21 }, titleMark: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: '#dff2ec' }, titleMarkText: { color: '#0f766e', fontSize: 28 }, title: { color: '#10231f', fontSize: 25, fontWeight: '800' }, subtitle: { color: '#64748b', fontSize: 13, lineHeight: 19, marginTop: 2 }, intro: { marginTop: 21, backgroundColor: '#0f766e', padding: 18, borderRadius: 20 }, introTitle: { color: '#fff', fontSize: 17, fontWeight: '800' }, introBody: { color: '#d7f6ec', fontSize: 12, lineHeight: 18, marginTop: 5 }, uploadButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12, borderRadius: 13, backgroundColor: '#0b9b70' }, uploadIcon: { color: '#fff', fontSize: 21, fontWeight: '800' }, uploadLabel: { color: '#fff', fontSize: 13, fontWeight: '800' }, sectionRow: { marginTop: 23, marginBottom: 2, flexDirection: 'row', alignItems: 'center', gap: 8 }, sectionTitle: { color: '#10231f', fontSize: 16, fontWeight: '800' }, count: { color: '#0f766e', backgroundColor: '#dff2ec', overflow: 'hidden', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2, fontSize: 11, fontWeight: '800' }, loader: { marginTop: 30 }, card: { backgroundColor: '#fff', borderRadius: 19, borderWidth: 1, borderColor: '#e6ecef', padding: 14, marginTop: 11, shadowColor: '#19342b', shadowOpacity: 0.04, shadowOffset: { width: 0, height: 4 }, shadowRadius: 9, elevation: 1 }, documentTop: { flexDirection: 'row', alignItems: 'center', gap: 11 }, docIcon: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#e7f2f0' }, docIconText: { color: '#0f766e', fontSize: 22, fontWeight: '700' }, docTitle: { color: '#10231f', fontSize: 15, lineHeight: 20, fontWeight: '700' }, meta: { color: '#94a3b8', fontSize: 10, marginTop: 3 }, actions: { flexDirection: 'row', gap: 8, marginTop: 13 }, textButton: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 42, borderRadius: 12, borderWidth: 1, borderColor: '#cfe4dc', backgroundColor: '#fff' }, textButtonLabel: { color: '#0f766e', fontSize: 12, fontWeight: '800' }, voiceButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 42, borderRadius: 12, backgroundColor: '#0f766e' }, voiceButtonLabel: { color: '#fff', fontSize: 12, fontWeight: '800' }, voiceButtonIcon: { color: '#c9f2e2', fontWeight: '800', fontSize: 13 }, pressed: { opacity: 0.8 }, error: { marginTop: 16, color: '#b91c1c', fontSize: 12 }, empty: { backgroundColor: '#fff', borderRadius: 18, padding: 18, marginTop: 13, borderWidth: 1, borderColor: '#e6ecef' }, emptyMark: { width: 42, height: 42, borderRadius: 13, backgroundColor: '#e7f2f0', alignItems: 'center', justifyContent: 'center' }, emptyMarkText: { color: '#0f766e', fontSize: 23 }, emptyTitle: { color: '#10231f', fontSize: 16, fontWeight: '800', marginTop: 12 }, emptyBody: { color: '#64748b', fontSize: 12, lineHeight: 18, marginTop: 4 }, button: { alignItems: 'center', justifyContent: 'center', marginTop: 13, minHeight: 43, borderRadius: 12, backgroundColor: '#0f766e', paddingHorizontal: 14 }, buttonText: { color: '#fff', fontSize: 13, fontWeight: '700' } });
