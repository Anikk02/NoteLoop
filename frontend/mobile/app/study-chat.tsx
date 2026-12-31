import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { apiFetch, uploadStudyFile } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

type DocumentRow = { id: string; title: string; filename: string; size: number };

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const IMAGE_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

function resolveUploadFile(name?: string, mimeType?: string) {
  const cleanName = (name || 'document').trim() || 'document';
  const normalizedMime = (mimeType || '').toLowerCase();
  if (/\.(pdf|docx|jpe?g|png|webp)$/i.test(cleanName)) {
    const lower = cleanName.toLowerCase();
    const fallbackMime = lower.endsWith('.docx')
      ? DOCX_MIME
      : lower.endsWith('.png')
        ? 'image/png'
        : lower.endsWith('.webp')
          ? 'image/webp'
          : lower.endsWith('.jpg') || lower.endsWith('.jpeg')
            ? 'image/jpeg'
            : 'application/pdf';
    return { filename: cleanName, mimeType: normalizedMime || fallbackMime };
  }
  if (/\.doc$/i.test(cleanName) || normalizedMime === 'application/msword') {
    throw new Error('Legacy .doc files are not supported. Save the file as .docx or .pdf and try again.');
  }
  if (normalizedMime === 'application/pdf' || normalizedMime === 'application/x-pdf') {
    return { filename: `${cleanName}.pdf`, mimeType: 'application/pdf' };
  }
  if (normalizedMime === DOCX_MIME) {
    return { filename: `${cleanName}.docx`, mimeType: DOCX_MIME };
  }
  if (IMAGE_MIME_EXT[normalizedMime]) {
    return { filename: `${cleanName}${IMAGE_MIME_EXT[normalizedMime]}`, mimeType: normalizedMime };
  }
  throw new Error('Choose a PDF, Word .docx, or JPG/PNG/WebP image.');
}

export default function StudyChat() {
  const router = useRouter();
  const { t } = useI18n();
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try { setDocuments(await (await apiFetch('/api/documents?fields=id,title,filename,size&order_by=created_at%3Adesc')).json()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load documents.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const uploadFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/x-pdf', DOCX_MIME, 'image/jpeg', 'image/png', 'image/webp'],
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

  const scanPhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError('Allow camera access in Profile → App permissions to scan a document photo.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.55 });
      if (result.canceled) return;
      const asset = result.assets[0];
      const { filename, mimeType } = resolveUploadFile(asset.fileName || `scan-${Date.now()}.jpg`, asset.mimeType || 'image/jpeg');
      setUploading(true);
      setError('');
      await uploadStudyFile(asset.uri, filename, mimeType);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not scan this photo.');
    } finally {
      setUploading(false);
    }
  };

  const confirmDelete = (document: DocumentRow) => {
    Alert.alert(t('study.deleteTitle'), t('study.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await apiFetch(`/api/documents?id=${encodeURIComponent(document.id)}`, { method: 'DELETE' });
              setDocuments((current) => current.filter((item) => item.id !== document.id));
            } catch (reason) {
              setError(reason instanceof Error ? reason.message : 'Could not delete this document.');
            }
          })();
        },
      },
    ]);
  };

  return <FlatList
    style={styles.page}
    contentContainerStyle={styles.content}
    data={documents}
    keyExtractor={(item) => item.id}
    initialNumToRender={8}
    windowSize={7}
    ListHeaderComponent={
      <>
        <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} accessibilityRole="button" style={styles.backButton}><Text style={styles.back}>‹</Text><Text style={styles.backLabel}>{t('app.space')}</Text></Pressable>
        <View style={styles.titleRow}><View style={styles.titleMark}><Text style={styles.titleMarkText}>✦</Text></View><View style={{ flex: 1 }}><Text style={styles.title}>{t('study.title')}</Text><Text style={styles.subtitle}>{t('study.subtitle')}</Text></View></View>
        <View style={styles.intro}><Text style={styles.introTitle}>{t('study.introTitle')}</Text><Text style={styles.introBody}>{t('study.introBody')}</Text></View>
        <View style={styles.uploadRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('study.uploadBtn')} disabled={uploading} onPress={() => void uploadFile()} style={({ pressed }) => [styles.uploadButton, (pressed || uploading) && styles.pressed]}><Text style={styles.uploadIcon}>{uploading ? '…' : '↑'}</Text><Text style={styles.uploadLabel}>{uploading ? t('study.uploadingBtn') : t('study.uploadBtn')}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('study.takePhoto')} disabled={uploading} onPress={() => void scanPhoto()} style={({ pressed }) => [styles.scanButton, (pressed || uploading) && styles.pressed]}><Text style={styles.scanLabel}>{t('study.takePhoto')}</Text></Pressable>
        </View>
        <View style={styles.sectionRow}><Text style={styles.sectionTitle}>{t('study.yourDocs')}</Text><Text style={styles.count}>{documents.length}</Text></View>
        {loading && <ActivityIndicator color="#0f766e" style={styles.loader} />}
        {!!error && <Text style={styles.error}>{error}</Text>}
        {!loading && !documents.length && !error && <View style={styles.empty}><View style={styles.emptyMark}><Text style={styles.emptyMarkText}>▤</Text></View><Text style={styles.emptyTitle}>{t('study.noDocsTitle')}</Text><Text style={styles.emptyBody}>{t('study.noDocsBody')}</Text><Pressable onPress={() => void load()} style={styles.button}><Text style={styles.buttonText}>{t('study.refreshDocs')}</Text></Pressable></View>}
      </>
    }
    renderItem={({ item: document }) => (
      <View style={styles.card}>
        <View style={styles.documentTop}>
          <View style={styles.docIcon}><Text style={styles.docIconText}>▤</Text></View>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={styles.docTitle}>{document.title}</Text>
            <Text style={styles.meta}>{document.filename} · {(document.size / 1024).toFixed(0)} KB</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${document.title}`} onPress={() => confirmDelete(document)} style={styles.deleteButton}>
            <Text style={styles.deleteText}>×</Text>
          </Pressable>
        </View>
        <View style={styles.actions}><Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: document.id } })} style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}><Text style={styles.textButtonLabel}>{t('study.textChat')}</Text></Pressable><Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/tutor/[id]', params: { id: document.id } })} style={({ pressed }) => [styles.voiceButton, pressed && styles.pressed]}><Text style={styles.voiceButtonIcon}>◉</Text><Text style={styles.voiceButtonLabel}>{t('study.voiceTutor')}</Text></Pressable></View>
      </View>
    )}
  />;
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: '#f5f7fb' }, content: { padding: 20, paddingTop: 18, paddingBottom: 40 }, backButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8 }, back: { color: '#0f766e', fontSize: 26, lineHeight: 28, fontWeight: '600' }, backLabel: { color: '#64748b', letterSpacing: 1.2, fontSize: 10, fontWeight: '800' }, titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 21 }, titleMark: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: '#dff2ec' }, titleMarkText: { color: '#0f766e', fontSize: 28 }, title: { color: '#10231f', fontSize: 25, fontWeight: '800' }, subtitle: { color: '#64748b', fontSize: 13, lineHeight: 19, marginTop: 2 }, intro: { marginTop: 21, backgroundColor: '#0f766e', padding: 18, borderRadius: 20 }, introTitle: { color: '#fff', fontSize: 17, fontWeight: '800' }, introBody: { color: '#d7f6ec', fontSize: 12, lineHeight: 18, marginTop: 5 }, uploadRow: { flexDirection: 'row', gap: 8, marginTop: 12 }, uploadButton: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 13, backgroundColor: '#0b9b70', paddingHorizontal: 10 }, uploadIcon: { color: '#fff', fontSize: 19, fontWeight: '800' }, uploadLabel: { color: '#fff', fontSize: 12, fontWeight: '800', flexShrink: 1 }, scanButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#e7f2f0', borderWidth: 1, borderColor: '#cfe4dc', paddingHorizontal: 13 }, scanLabel: { color: '#0f766e', fontSize: 12, fontWeight: '800' }, sectionRow: { marginTop: 23, marginBottom: 2, flexDirection: 'row', alignItems: 'center', gap: 8 }, sectionTitle: { color: '#10231f', fontSize: 16, fontWeight: '800' }, count: { color: '#0f766e', backgroundColor: '#dff2ec', overflow: 'hidden', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2, fontSize: 11, fontWeight: '800' }, loader: { marginTop: 30 }, card: { backgroundColor: '#fff', borderRadius: 19, borderWidth: 1, borderColor: '#e6ecef', padding: 14, marginTop: 11, shadowColor: '#19342b', shadowOpacity: 0.04, shadowOffset: { width: 0, height: 4 }, shadowRadius: 9, elevation: 1 }, documentTop: { flexDirection: 'row', alignItems: 'center', gap: 11 }, docIcon: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#e7f2f0' }, docIconText: { color: '#0f766e', fontSize: 22, fontWeight: '700' }, docTitle: { color: '#10231f', fontSize: 15, lineHeight: 20, fontWeight: '700' }, meta: { color: '#94a3b8', fontSize: 10, marginTop: 3 }, deleteButton: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#fff1f2' }, deleteText: { color: '#be123c', fontSize: 19, fontWeight: '700', lineHeight: 21 }, actions: { flexDirection: 'row', gap: 8, marginTop: 13 }, textButton: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 42, borderRadius: 12, borderWidth: 1, borderColor: '#cfe4dc', backgroundColor: '#fff' }, textButtonLabel: { color: '#0f766e', fontSize: 12, fontWeight: '800' }, voiceButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 42, borderRadius: 12, backgroundColor: '#0f766e' }, voiceButtonLabel: { color: '#fff', fontSize: 12, fontWeight: '800' }, voiceButtonIcon: { color: '#c9f2e2', fontWeight: '800', fontSize: 13 }, pressed: { opacity: 0.8 }, error: { marginTop: 16, color: '#b91c1c', fontSize: 12 }, empty: { backgroundColor: '#fff', borderRadius: 18, padding: 18, marginTop: 13, borderWidth: 1, borderColor: '#e6ecef' }, emptyMark: { width: 42, height: 42, borderRadius: 13, backgroundColor: '#e7f2f0', alignItems: 'center', justifyContent: 'center' }, emptyMarkText: { color: '#0f766e', fontSize: 23 }, emptyTitle: { color: '#10231f', fontSize: 16, fontWeight: '800', marginTop: 12 }, emptyBody: { color: '#64748b', fontSize: 12, lineHeight: 18, marginTop: 4 }, button: { alignItems: 'center', justifyContent: 'center', marginTop: 13, minHeight: 43, borderRadius: 12, backgroundColor: '#0f766e', paddingHorizontal: 14 }, buttonText: { color: '#fff', fontSize: 13, fontWeight: '700' } });
