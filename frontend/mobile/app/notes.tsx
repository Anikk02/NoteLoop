import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import FormattedAnswer, { markdownToPlainText } from '@/components/FormattedAnswer';

type Note = { id: string; title: string; subject: string; content: string; pinned: boolean; created_at: string; updated_at: string; preview?: string };
function dateLabel(value: string) { const date = new Date(value); if (Number.isNaN(date.getTime())) return ''; return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); }

export default function Notes() {
  const router = useRouter();
  const [notes, setNotes] = useState<Note[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [viewing, setViewing] = useState<Note | null>(null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setNotes(await (await apiFetch('/api/notes?order_by=updated_at%3Adesc')).json()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load your notes.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...notes]
      .filter((note) => !query || `${note.title} ${note.subject} ${note.content}`.toLowerCase().includes(query))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at))
      .map((note) => ({ ...note, preview: note.content ? markdownToPlainText(note.content) : 'No content yet.' }));
  }, [notes, search]);

  const clearForm = () => { setTitle(''); setSubject(''); setContent(''); setError(''); };
  const createNote = async () => {
    if (!title.trim() || saving) return;
    setSaving(true); setError('');
    try { await apiFetch('/api/notes', { method: 'POST', body: JSON.stringify({ title: title.trim(), subject: subject.trim(), content, pinned: false }) }); setCreateOpen(false); clearForm(); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save this note.'); }
    finally { setSaving(false); }
  };
  const togglePin = async (note: Note) => { try { await apiFetch(`/api/notes?id=${encodeURIComponent(note.id)}`, { method: 'PATCH', body: JSON.stringify({ pinned: !note.pinned }) }); await load(); if (viewing?.id === note.id) setViewing({ ...viewing, pinned: !note.pinned }); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not update this note.'); } };
  const remove = async (note: Note) => { try { await apiFetch(`/api/notes?id=${encodeURIComponent(note.id)}`, { method: 'DELETE' }); setViewing(null); await load(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not delete this note.'); } };

  return <View style={styles.page}>
    <FlatList
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      data={loading ? [] : filtered}
      keyExtractor={(item) => item.id}
      initialNumToRender={10}
      windowSize={7}
      ListHeaderComponent={
        <>
          <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} style={styles.back}><Text style={styles.backArrow}>‹</Text><Text style={styles.backLabel}>YOUR STUDY SPACE</Text></Pressable>
          <View style={styles.titleRow}><View style={styles.titleIcon}><Text style={styles.titleIconText}>▤</Text></View><View><Text style={styles.title}>Notes</Text><Text style={styles.subtitle}>Collect your ideas and class notes.</Text></View></View>
          <View style={styles.controls}><View style={styles.searchBox}><Text style={styles.searchIcon}>⌕</Text><TextInput value={search} onChangeText={setSearch} placeholder="Search notes…" placeholderTextColor="#9aa7a1" style={styles.searchInput} /></View><Pressable accessibilityRole="button" onPress={() => { clearForm(); setCreateOpen(true); }} style={styles.newButton}><Text style={styles.newButtonText}>＋ New</Text></Pressable></View>
          {!!error && !createOpen && !viewing && <Text style={styles.error}>{error}</Text>}
          {loading && <ActivityIndicator color="#0f766e" style={{ marginTop: 30 }} />}
          {!loading && filtered.length === 0 && <View style={styles.empty}><View style={styles.emptyIcon}><Text style={styles.emptyIconText}>▤</Text></View><Text style={styles.emptyTitle}>{search ? 'No matching notes' : 'No notes yet'}</Text><Text style={styles.emptyBody}>{search ? 'Try a different search term.' : 'Capture lecture notes, ideas and summaries. Pin the important ones to keep them at the top.'}</Text>{!search && <Pressable onPress={() => { clearForm(); setCreateOpen(true); }} style={styles.emptyButton}><Text style={styles.emptyButtonText}>Write your first note</Text></Pressable>}</View>}
        </>
      }
      renderItem={({ item: note, index }) => (
        <Pressable onPress={() => setViewing(note)} style={({ pressed }) => [styles.noteCard, { marginTop: index === 0 ? 12 : 9 }, pressed && styles.pressed]}>
          <View style={[styles.cardStripe, { backgroundColor: ['#12a77b', '#7d68dc', '#eea332', '#3a9ed0'][index % 4] }]} />
          <View style={styles.noteTop}><View style={styles.noteHead}>{!!note.subject && <Text style={styles.subject}>{note.subject}</Text>}<Text numberOfLines={2} style={styles.noteTitle}>{note.title}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={note.pinned ? 'Unpin note' : 'Pin note'} onPress={(event) => { event.stopPropagation(); void togglePin(note); }} style={styles.pinButton}><Text style={[styles.pinText, note.pinned && styles.pinnedText]}>{note.pinned ? '◆' : '◇'}</Text></Pressable></View>
          <Text numberOfLines={4} style={styles.notePreview}>{note.preview}</Text>
          <View style={styles.cardFooter}><Text style={styles.noteDate}>{dateLabel(note.updated_at || note.created_at)}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Delete ${note.title}`} onPress={(event) => { event.stopPropagation(); void remove(note); }} style={styles.deleteButton}><Text style={styles.deleteText}>×</Text></Pressable></View>
        </Pressable>
      )}
    />

    <Modal transparent visible={createOpen} animationType="fade" onRequestClose={() => setCreateOpen(false)}><View style={styles.backdrop}><View style={styles.modal}><View style={styles.modalHeader}><Text style={styles.modalTitle}>New note</Text><Pressable onPress={() => setCreateOpen(false)}><Text style={styles.close}>×</Text></Pressable></View><ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled"><Text style={styles.label}>TITLE</Text><TextInput autoFocus value={title} onChangeText={setTitle} placeholder="e.g. Krebs cycle overview" placeholderTextColor="#9aa7a1" style={styles.input} /><Text style={styles.label}>SUBJECT</Text><TextInput value={subject} onChangeText={setSubject} placeholder="e.g. Biology" placeholderTextColor="#9aa7a1" style={styles.input} /><Text style={styles.label}>CONTENT</Text><TextInput value={content} onChangeText={setContent} placeholder="Write your note…" placeholderTextColor="#9aa7a1" multiline textAlignVertical="top" style={styles.contentInput} />{!!error && <Text style={styles.error}>{error}</Text>}<Pressable disabled={!title.trim() || saving} onPress={() => void createNote()} style={[styles.saveButton, (!title.trim() || saving) && styles.disabled]}>{saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save note</Text>}</Pressable></ScrollView></View></View></Modal>

    <Modal transparent visible={viewing !== null} animationType="slide" onRequestClose={() => setViewing(null)}><View style={styles.backdrop}><View style={styles.detailModal}><View style={styles.modalHeader}><Text numberOfLines={1} style={styles.modalTitle}>{viewing?.title}</Text><Pressable onPress={() => setViewing(null)}><Text style={styles.close}>×</Text></Pressable></View>{viewing && <ScrollView contentContainerStyle={styles.detailBody}><View style={styles.detailMeta}>{!!viewing.subject && <Text style={styles.subject}>{viewing.subject}</Text>}<Text style={styles.noteDate}>{dateLabel(viewing.updated_at || viewing.created_at)}</Text></View><View style={styles.detailContent}>{viewing.content ? <FormattedAnswer text={viewing.content} style={styles.detailText} /> : <Text style={styles.detailText}>No content yet.</Text>}</View><View style={styles.detailActions}><Pressable onPress={() => void togglePin(viewing)} style={styles.actionButton}><Text style={styles.actionText}>{viewing.pinned ? '◆  Unpin note' : '◇  Pin note'}</Text></Pressable><Pressable onPress={() => void remove(viewing)} style={styles.deleteAction}><Text style={styles.deleteActionText}>Delete note</Text></Pressable></View></ScrollView>}</View></View></Modal>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb' }, content: { padding: 18, paddingBottom: 40 }, back: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7 }, backArrow: { color: '#0f766e', fontSize: 26, lineHeight: 29 }, backLabel: { color: '#71827a', fontSize: 9, letterSpacing: 1.2, fontWeight: '800' }, titleRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 17 }, titleIcon: { width: 45, height: 45, borderRadius: 14, backgroundColor: '#fff1dd', alignItems: 'center', justifyContent: 'center' }, titleIconText: { color: '#aa731c', fontSize: 22, fontWeight: '700' }, title: { color: '#142a22', fontSize: 23, fontWeight: '800' }, subtitle: { color: '#82908a', fontSize: 11, marginTop: 2 }, controls: { flexDirection: 'row', gap: 8, marginTop: 16 }, searchBox: { flex: 1, minHeight: 42, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e1e8e4' }, searchIcon: { color: '#8a9a92', fontSize: 23, marginRight: 5 }, searchInput: { flex: 1, color: '#24372e', fontSize: 11 }, newButton: { minHeight: 42, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#079c70' }, newButtonText: { color: '#fff', fontSize: 11, fontWeight: '800' }, noteList: { gap: 9, marginTop: 12 }, noteCard: { overflow: 'hidden', borderRadius: 17, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e7ece9', padding: 13 }, pressed: { opacity: 0.82 }, cardStripe: { position: 'absolute', top: 0, left: 0, bottom: 0, width: 3 }, noteTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, noteHead: { flex: 1 }, subject: { alignSelf: 'flex-start', overflow: 'hidden', color: '#357ca3', backgroundColor: '#eaf6fb', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3, fontSize: 8, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 }, noteTitle: { color: '#20342b', fontSize: 13, fontWeight: '800', marginTop: 4 }, pinButton: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: '#f7f8f7' }, pinText: { color: '#a6b1ab', fontSize: 17 }, pinnedText: { color: '#e2a32c' }, notePreview: { color: '#6f7e77', fontSize: 11, lineHeight: 17, marginTop: 8 }, cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 9 }, noteDate: { color: '#a0aaa5', fontSize: 9 }, deleteButton: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }, deleteText: { color: '#a4aeaa', fontSize: 20 }, empty: { minHeight: 220, alignItems: 'center', justifyContent: 'center', padding: 22, marginTop: 12, borderRadius: 18, borderWidth: 1, borderStyle: 'dashed', borderColor: '#dce6e2', backgroundColor: '#fbfdfd' }, emptyIcon: { width: 45, height: 45, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff1dd' }, emptyIconText: { color: '#aa731c', fontSize: 23 }, emptyTitle: { color: '#182c24', fontWeight: '800', fontSize: 15, marginTop: 11 }, emptyBody: { color: '#87948e', fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 4 }, emptyButton: { marginTop: 12, backgroundColor: '#079c70', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 }, emptyButtonText: { color: '#fff', fontWeight: '800', fontSize: 10 }, error: { color: '#bd3939', fontSize: 10, marginTop: 9 },
  backdrop: { flex: 1, justifyContent: 'center', padding: 12, backgroundColor: 'rgba(20,34,29,0.48)' }, modal: { maxHeight: '92%', overflow: 'hidden', borderRadius: 19, backgroundColor: '#fff' }, detailModal: { maxHeight: '88%', overflow: 'hidden', borderRadius: 19, backgroundColor: '#fff' }, modalHeader: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 17, borderBottomWidth: 1, borderBottomColor: '#eef1ef' }, modalTitle: { flex: 1, color: '#1b2b24', fontSize: 18, fontWeight: '800' }, close: { color: '#92a099', fontSize: 28, lineHeight: 30 }, modalBody: { padding: 15, paddingBottom: 18 }, label: { color: '#788a81', fontSize: 9, letterSpacing: 1.1, fontWeight: '800', marginTop: 12, marginBottom: 6 }, input: { minHeight: 43, borderRadius: 11, borderWidth: 1, borderColor: '#dfe7e3', paddingHorizontal: 11, color: '#24372e', fontSize: 12 }, contentInput: { minHeight: 180, maxHeight: 320, borderRadius: 11, borderWidth: 1, borderColor: '#dfe7e3', paddingHorizontal: 11, paddingTop: 11, color: '#24372e', fontSize: 12, lineHeight: 19 }, saveButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 13, borderRadius: 11, backgroundColor: '#079c70' }, saveText: { color: '#fff', fontWeight: '800', fontSize: 12 }, disabled: { opacity: 0.5 }, detailBody: { padding: 17, paddingBottom: 22 }, detailMeta: { flexDirection: 'row', alignItems: 'center', gap: 9 }, detailContent: { marginTop: 16 }, detailText: { color: '#394a42', fontSize: 14, lineHeight: 23 }, detailActions: { flexDirection: 'row', gap: 8, marginTop: 22 }, actionButton: { flex: 1, minHeight: 41, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#eaf6f0' }, actionText: { color: '#137657', fontSize: 11, fontWeight: '800' }, deleteAction: { minHeight: 41, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#fff0f0' }, deleteActionText: { color: '#c34343', fontSize: 11, fontWeight: '800' },
});
