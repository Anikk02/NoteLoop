import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { apiFetch } from '@/lib/api';
import FormattedAnswer from '@/components/FormattedAnswer';

type ChatLine = { id: string; role: 'user' | 'assistant'; content: string };
const SUGGESTIONS = ['Summarise the key ideas', 'Explain one concept simply', 'What should I remember?'];

function presentMessage(message: ChatLine): ChatLine {
  if (message.role !== 'assistant') return message;
  try {
    const decoded = JSON.parse(message.content) as unknown;
    const extract = (value: unknown): string | null => {
      if (Array.isArray(value)) {
        for (const item of value) { const answer = extract(item); if (answer) return answer; }
      }
      if (value && typeof value === 'object') {
        const record = value as Record<string, unknown>;
        if (typeof record.answer === 'string' && record.answer.trim()) return record.answer.trim();
        if (typeof record.text === 'string' && record.text.trim()) return record.text.trim();
        if (record.content && typeof record.content === 'object') return extract(record.content);
        if (Array.isArray(record.parts)) return record.parts.map((part) => part && typeof part === 'object' && typeof (part as Record<string, unknown>).text === 'string' ? (part as Record<string, string>).text : '').join('').trim() || null;
      }
      return null;
    };
    const answer = extract(decoded);
    if (answer) return { ...message, content: answer };
    if (typeof decoded === 'string') return { ...message, content: decoded };
  } catch { /* old plain-text replies are displayed as-is */ }
  return message;
}

export default function TextChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const [title, setTitle] = useState('Your document');
  const [messages, setMessages] = useState<ChatLine[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [docResponse, messageResponse] = await Promise.all([
        apiFetch(`/api/documents?id=${encodeURIComponent(id)}`),
        apiFetch(`/api/chat_messages?document_id=${encodeURIComponent(id)}&order_by=created_at%3Aasc`),
      ]);
      const documents = await docResponse.json();
      const history = await messageResponse.json();
      if (documents[0]?.title) setTitle(documents[0].title);
      setMessages((history as ChatLine[]).map(presentMessage));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load this conversation.'); }
    finally { setLoading(false); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { scrollRef.current?.scrollToEnd({ animated: true }); }, [messages, sending]);

  const ask = async (question = input) => {
    const trimmed = question.trim();
    if (!trimmed || sending) return;
    setInput(''); setError(''); setSending(true);
    setMessages((current) => [...current, { id: `local-${Date.now()}`, role: 'user', content: trimmed }]);
    try {
      const response = await apiFetch('/api/chat', { method: 'POST', body: JSON.stringify({ document_id: id, question: trimmed }) });
      const payload = await response.json();
      const assistant = (payload.messages as ChatLine[]).filter((message) => message.role === 'assistant').map(presentMessage);
      setMessages((current) => [...current, ...assistant]);
    } catch (reason) {
      setMessages((current) => [...current, { id: `error-${Date.now()}`, role: 'assistant', content: reason instanceof Error ? reason.message : 'The request failed. Please try again.' }]);
    } finally { setSending(false); }
  };

  return <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={10}>
    <View style={styles.header}>
      <Pressable onPress={() => router.canGoBack() ? router.back() : router.replace('/study-chat')} accessibilityRole="button" style={styles.backButton}><Text style={styles.back}>‹</Text></Pressable>
      <View style={styles.headerInfo}><Text style={styles.eyebrow}>TEXT TUTOR</Text><Text numberOfLines={1} style={styles.headerTitle}>{title}</Text></View>
      <View style={styles.headerBadge}><Text style={styles.headerBadgeText}>✦</Text></View>
    </View>
    <ScrollView ref={scrollRef} style={styles.thread} contentContainerStyle={styles.threadContent} keyboardShouldPersistTaps="handled">
      {loading && <ActivityIndicator color="#0f766e" style={{ marginTop: 32 }} />}
      {!loading && messages.length === 0 && <View style={styles.welcome}><View style={styles.welcomeMark}><Text style={styles.welcomeMarkText}>✦</Text></View><Text style={styles.welcomeTitle}>Let’s study this together</Text><Text style={styles.welcomeBody}>Ask a question about the document, or pick a prompt below to get started.</Text><View style={styles.suggestions}>{SUGGESTIONS.map((suggestion) => <Pressable key={suggestion} onPress={() => void ask(suggestion)} style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}><Text style={styles.suggestionText}>{suggestion}</Text><Text style={styles.suggestionArrow}>›</Text></Pressable>)}</View></View>}
      {messages.map((message) => <View key={message.id} style={[styles.messageRow, message.role === 'user' && styles.userRow]}>
        {message.role === 'assistant' && <View style={styles.assistantMark}><Text style={styles.assistantMarkText}>✦</Text></View>}
        <View style={{ maxWidth: '84%' }}>
          <View style={[styles.bubble, message.role === 'user' ? styles.userBubble : styles.assistantBubble]}>{message.role === 'assistant' ? <FormattedAnswer text={message.content} style={styles.messageText} /> : <Text style={[styles.messageText, styles.userText]}>{message.content}</Text>}</View>
        </View>
      </View>)}
      {sending && <View style={styles.messageRow}><View style={styles.assistantMark}><Text style={styles.assistantMarkText}>✦</Text></View><View style={[styles.bubble, styles.assistantBubble]}><View style={styles.loadingRow}><ActivityIndicator size="small" color="#0f766e" /><Text style={styles.loadingText}>Thinking through your PDF…</Text></View></View></View>}
      {!!error && <Text style={styles.error}>{error}</Text>}
    </ScrollView>
    <View style={styles.composerWrap}><View style={styles.composer}><TextInput value={input} onChangeText={setInput} editable={!sending} multiline placeholder="Ask about this document…" placeholderTextColor="#94a3b8" style={styles.input} onSubmitEditing={() => void ask()} returnKeyType="send" /><Pressable accessibilityRole="button" accessibilityLabel="Send message" disabled={!input.trim() || sending} onPress={() => void ask()} style={[styles.sendButton, (!input.trim() || sending) && styles.sendDisabled]}><Text style={styles.sendIcon}>↑</Text></Pressable></View><Text style={styles.disclaimer}>Answers are grounded in the selected document.</Text></View>
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb' },
  header: { minHeight: 68, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#e8edf1', backgroundColor: '#fff' },
  backButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#f2f7f5' }, back: { color: '#0f766e', fontSize: 28, lineHeight: 30 },
  headerInfo: { flex: 1, marginLeft: 12 }, eyebrow: { color: '#0f766e', fontWeight: '800', fontSize: 9, letterSpacing: 1.5 }, headerTitle: { color: '#10231f', fontWeight: '700', fontSize: 15, marginTop: 2 },
  headerBadge: { width: 37, height: 37, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#e7f2f0' }, headerBadgeText: { color: '#0f766e', fontSize: 22 },
  thread: { flex: 1 }, threadContent: { padding: 16, paddingBottom: 22, gap: 15 },
  welcome: { marginTop: 28, padding: 19, borderRadius: 23, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8edf1' }, welcomeMark: { height: 46, width: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: '#e7f2f0', borderRadius: 15 }, welcomeMarkText: { color: '#0f766e', fontSize: 26 }, welcomeTitle: { color: '#10231f', fontSize: 20, fontWeight: '800', marginTop: 15 }, welcomeBody: { color: '#64748b', fontSize: 13, lineHeight: 20, marginTop: 6 }, suggestions: { gap: 8, marginTop: 18 }, suggestion: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 43, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e8edf1', backgroundColor: '#fbfdfc' }, suggestionText: { color: '#334155', fontSize: 12, fontWeight: '600' }, suggestionArrow: { color: '#0f766e', fontSize: 20 }, pressed: { opacity: 0.78 },
  messageRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 }, userRow: { justifyContent: 'flex-end' }, assistantMark: { width: 29, height: 29, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#0f766e' }, assistantMarkText: { color: '#fff', fontSize: 17 }, bubble: { paddingHorizontal: 14, paddingVertical: 11, borderRadius: 17 }, userBubble: { backgroundColor: '#0f766e', borderBottomRightRadius: 5 }, assistantBubble: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8edf1', borderBottomLeftRadius: 5 }, messageText: { color: '#24352f', fontSize: 14, lineHeight: 21 }, userText: { color: '#fff' },
  sources: { marginTop: 7, padding: 11, borderRadius: 13, backgroundColor: '#eaf5f1' }, sourceHeading: { color: '#0f766e', fontWeight: '800', letterSpacing: 1, fontSize: 9, marginBottom: 5 }, sourceText: { color: '#466159', fontSize: 11, lineHeight: 17, marginTop: 3 }, loadingRow: { flexDirection: 'row', gap: 8, alignItems: 'center' }, loadingText: { color: '#64748b', fontSize: 12 }, error: { color: '#b91c1c', fontSize: 12, marginHorizontal: 42 },
  composerWrap: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e8edf1' }, composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 5, paddingLeft: 13, borderWidth: 1, borderColor: '#dce4e8', borderRadius: 17, backgroundColor: '#fff' }, input: { flex: 1, maxHeight: 100, color: '#10231f', fontSize: 14, paddingTop: 10, paddingBottom: 8 }, sendButton: { width: 39, height: 39, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#0f766e' }, sendDisabled: { opacity: 0.4 }, sendIcon: { color: '#fff', fontWeight: '800', fontSize: 22, lineHeight: 24 }, disclaimer: { color: '#94a3b8', fontSize: 10, textAlign: 'center', marginTop: 6 },
});
