import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { createAudioPlayer, useAudioStream, requestRecordingPermissionsAsync } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiFetch } from '@/lib/api';
import FormattedAnswer from '@/components/FormattedAnswer';

type Line = { role: 'user' | 'assistant'; text: string };
const LIVE_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';

function toBase64(bytes: Uint8Array) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let encoded = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    encoded += alphabet[first >> 2];
    encoded += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)];
    encoded += second === undefined ? '=' : alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)];
    encoded += third === undefined ? '=' : alphabet[third & 63];
  }
  return encoded;
}

function fromBase64(encoded: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes = new Uint8Array(Math.floor(encoded.length * 3 / 4) - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0));
  let output = 0;
  for (let index = 0; index < encoded.length; index += 4) {
    const a = alphabet.indexOf(encoded[index]);
    const b = alphabet.indexOf(encoded[index + 1]);
    const c = encoded[index + 2] === '=' ? 0 : alphabet.indexOf(encoded[index + 2]);
    const d = encoded[index + 3] === '=' ? 0 : alphabet.indexOf(encoded[index + 3]);
    if (output < bytes.length) bytes[output++] = (a << 2) | (b >> 4);
    if (output < bytes.length) bytes[output++] = ((b & 15) << 4) | (c >> 2);
    if (output < bytes.length) bytes[output++] = ((c & 3) << 6) | d;
  }
  return bytes;
}

function pcmWavBase64(chunks: Uint8Array[], sampleRate: number) {
  const pcmLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const wav = new Uint8Array(44 + pcmLength);
  const view = new DataView(wav.buffer);
  const writeAscii = (offset: number, value: string) => { for (let index = 0; index < value.length; index++) wav[offset + index] = value.charCodeAt(index); };
  writeAscii(0, 'RIFF'); view.setUint32(4, 36 + pcmLength, true); writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); writeAscii(36, 'data'); view.setUint32(40, pcmLength, true);
  let offset = 44;
  for (const chunk of chunks) { wav.set(chunk, offset); offset += chunk.length; }
  return toBase64(wav);
}

async function playPcmResponse(chunks: Uint8Array[], sampleRate: number, registerCancel: (cancel: () => void) => void) {
  if (!chunks.length) return;
  const cacheDirectory = FileSystem.cacheDirectory;
  if (!cacheDirectory) throw new Error('Audio cache is unavailable on this device.');
  const uri = `${cacheDirectory}gemini-live-${Date.now()}.wav`;
  await FileSystem.writeAsStringAsync(uri, pcmWavBase64(chunks, sampleRate), { encoding: FileSystem.EncodingType.Base64 });
  const player = createAudioPlayer(uri);
  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = () => { if (settled) return; settled = true; clearTimeout(timeout); subscription.remove(); resolve(); };
      const timeout = setTimeout(() => { if (settled) return; settled = true; subscription.remove(); reject(new Error('Tutor audio playback timed out.')); }, 120000);
      const subscription = player.addListener('playbackStatusUpdate', (status) => {
        if (status.error) { if (settled) return; settled = true; clearTimeout(timeout); subscription.remove(); reject(new Error(status.error)); }
        else if (status.didJustFinish) finish();
      });
      registerCancel(() => { player.pause(); finish(); });
      player.play();
    });
  } finally {
    player.remove();
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  }
}

export default function LiveTutor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const socketRef = useRef<WebSocket | null>(null);
  const cancelPlaybackRef = useRef<(() => void) | null>(null);
  const responseRef = useRef('');
  const responseAudioRef = useRef<Uint8Array[]>([]);
  const outputSampleRateRef = useRef(24000);
  const finishingRef = useRef(false);
  const outputStartedRef = useRef(false);
  const transcriptRef = useRef('');
  const activeRef = useRef(false);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'listening' | 'speaking' | 'error'>('idle');
  const [messages, setMessages] = useState<Line[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const pulse = useRef(new Animated.Value(0)).current;

  const onAudio = useCallback((buffer: { data: ArrayBuffer; sampleRate: number }) => {
    const socket = socketRef.current;
    if (!activeRef.current || !socket || socket.readyState !== WebSocket.OPEN) return;
    const audio = toBase64(new Uint8Array(buffer.data));
    socket.send(JSON.stringify({ realtimeInput: { mediaChunks: [{ mimeType: `audio/pcm;rate=${buffer.sampleRate}`, data: audio }] } }));
  }, []);
  const { stream } = useAudioStream({ encoding: 'int16', sampleRate: 16000, channels: 1, onBuffer: onAudio });

  useEffect(() => {
    if (status !== 'listening' && status !== 'speaking') { pulse.stopAnimation(); pulse.setValue(0); return; }
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 800, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 800, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [pulse, status]);

  const startMic = useCallback(async () => {
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) throw new Error('Microphone permission is required for the voice tutor.');
    activeRef.current = true;
    await stream.start();
    setStatus('listening');
  }, [stream]);

  const stopMic = useCallback(async () => {
    activeRef.current = false;
    try { await stream.stop(); } catch { /* stream may already be stopped */ }
  }, [stream]);

  const endSession = useCallback(() => {
    void stopMic();
    socketRef.current?.close();
    socketRef.current = null;
    cancelPlaybackRef.current?.();
    cancelPlaybackRef.current = null;
    Speech.stop();
    setStatus('idle');
  }, [stopMic]);

  useEffect(() => () => {
    activeRef.current = false;
    try { void stream.stop(); } catch { /* screen is closing */ }
    socketRef.current?.close();
    Speech.stop();
  }, [stream]);

  const begin = async () => {
    if (status === 'connecting' || status === 'listening' || status === 'speaking') return;
    setStatus('connecting'); setError('');
    try {
      if (!id) throw new Error('Select a PDF before starting the tutor.');
      const body = await (await apiFetch('/api/live/session', { method: 'POST', body: JSON.stringify({ document_id: id }) })).json();
      if (!body?.token || !body?.model) throw new Error('The backend returned an incomplete Gemini Live session.');
      responseRef.current = ''; responseAudioRef.current = []; finishingRef.current = false; outputStartedRef.current = false; outputSampleRateRef.current = 24000;
      const socket = new WebSocket(`${LIVE_URL}?access_token=${encodeURIComponent(body.token)}`);
      socketRef.current = socket;
      socket.onopen = () => socket.send(JSON.stringify({ setup: { model: `models/${body.model}`, generationConfig: { responseModalities: ['AUDIO'] }, inputAudioTranscription: {}, outputAudioTranscription: {} } }));
      socket.onmessage = (event) => {
        let data: any;
        try { data = JSON.parse(String(event.data)); } catch { return; }
        if (data.error) {
          const detail = typeof data.error.message === 'string' ? data.error.message : typeof data.error.status === 'string' ? data.error.status : 'Gemini rejected the live session setup.';
          setError(detail.replace(/AIza[\w-]+/g, '[redacted]').replace(/auth_tokens\/[\w-]+/g, '[redacted]'));
          setStatus('error');
          socket.close();
          return;
        }
        if (data.error) {
          const detail = typeof data.error.message === 'string' ? data.error.message : typeof data.error.status === 'string' ? data.error.status : 'Gemini rejected the live session setup.';
          setError(detail.replace(/AIza[\w-]+/g, '[redacted]').replace(/auth_tokens\/[\w-]+/g, '[redacted]'));
          setStatus('error');
          socket.close();
          return;
        }
        if (data.setupComplete) { void startMic().catch((reason) => { setError(reason instanceof Error ? reason.message : 'Could not start microphone.'); setStatus('error'); }); return; }
        const server = data.serverContent;
        if (!server) return;
        if (server.inputTranscription?.text) {
          transcriptRef.current += server.inputTranscription.text;
          setDraft(transcriptRef.current);
          if (server.inputTranscription.finished) {
            const transcript = transcriptRef.current;
            transcriptRef.current = '';
            setMessages((previous) => [...previous, { role: 'user', text: transcript }]);
            setDraft('');
          }
        }
        if (server.outputTranscription?.text) responseRef.current += server.outputTranscription.text;
        for (const part of server.modelTurn?.parts ?? []) {
          const encoded = part.inlineData?.data;
          if (!encoded) continue;
          if (!outputStartedRef.current) { outputStartedRef.current = true; setStatus('speaking'); void stopMic(); }
          const sampleRate = Number(part.inlineData?.mimeType?.match(/rate=(\d+)/)?.[1] || 24000);
          outputSampleRateRef.current = sampleRate;
          responseAudioRef.current.push(fromBase64(encoded));
        }
        if (server.turnComplete && !finishingRef.current) {
          finishingRef.current = true;
          void stopMic();
          setStatus('speaking');
          void (async () => {
            const answer = responseRef.current.trim();
            try {
              if (responseAudioRef.current.length) await playPcmResponse(responseAudioRef.current, outputSampleRateRef.current, (cancel) => { cancelPlaybackRef.current = cancel; });
              else if (answer) await new Promise<void>((resolve) => Speech.speak(answer, { rate: 0.95, onDone: resolve, onError: resolve }));
            } catch {
              if (answer) await new Promise<void>((resolve) => Speech.speak(answer, { rate: 0.95, onDone: resolve, onError: resolve }));
            }
            cancelPlaybackRef.current = null;
            if (socketRef.current !== socket) return;
            if (answer) setMessages((previous) => [...previous, { role: 'assistant', text: answer }]);
            responseRef.current = ''; responseAudioRef.current = []; finishingRef.current = false; outputStartedRef.current = false; setDraft('');
            await startMic().catch((reason) => { setError(reason instanceof Error ? reason.message : 'Could not restart microphone.'); setStatus('error'); });
          })();
        }
      };
      socket.onerror = () => { setError('Could not connect to Gemini Live. Check the backend and Gemini Live access.'); setStatus('error'); };
      socket.onclose = (event) => { activeRef.current = false; if (socketRef.current === socket) { socketRef.current = null; setError((previous) => previous || (event.reason ? `Tutor connection closed (${event.code}): ${event.reason}` : `Tutor connection closed (${event.code}). Check Gemini Live access and reconnect.`)); setStatus((current) => current === 'idle' ? current : 'error'); } };
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start the voice tutor.');
      setStatus('error');
    }
  };

  const sendText = () => {
    const question = draft.trim(); const socket = socketRef.current;
    if (!question || !socket || socket.readyState !== WebSocket.OPEN) return;
    void stopMic();
    setMessages((previous) => [...previous, { role: 'user', text: question }]); setDraft('');
    socket.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: question }] }], turnComplete: true } }));
  };

  return <View style={[styles.page, { paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 14) }]}>
    <View style={styles.header}><Pressable onPress={() => { endSession(); router.canGoBack() ? router.back() : router.replace('/study-chat'); }} accessibilityRole="button"><Text style={styles.back}>‹ Back</Text></Pressable><Text style={styles.heading}>Voice tutor</Text><View style={{ width: 48 }} /></View>
    <Text style={styles.subtitle}>Ask about this PDF out loud. The tutor listens and speaks its explanation.</Text>
    <ScrollView style={styles.thread} contentContainerStyle={styles.threadContent}>
      {messages.map((message, index) => <View key={`${index}-${message.role}`} style={[styles.bubble, message.role === 'user' ? styles.userBubble : styles.assistantBubble]}>{message.role === 'assistant' ? <FormattedAnswer text={message.text} style={styles.message} /> : <Text style={[styles.message, styles.userMessage]}>{message.text}</Text>}</View>)}
      {!!draft && <View style={styles.bubble}><FormattedAnswer text={draft} style={styles.message} /></View>}
      {messages.length === 0 && <Text style={styles.empty}>Start a session, then ask a question about the selected document.</Text>}
    </ScrollView>
    {!!error && status !== 'error' && <Text style={styles.error}>{error}</Text>}
    {status === 'idle' || status === 'error' ? <Pressable accessibilityRole="button" onPress={() => void begin()} style={styles.startButton}><Text style={styles.buttonText}>{status === 'error' ? 'Reconnect tutor' : 'Start voice tutor'}</Text></Pressable> : <View style={styles.activePanel}><View style={styles.statusLine}>{status === 'connecting' && <ActivityIndicator color="#0f766e" />}<Text style={styles.statusText}>{status === 'connecting' ? 'Connecting to tutor…' : status === 'speaking' ? 'Tutor is speaking…' : 'Listening…'}</Text></View><Pressable accessibilityRole="button" onPress={endSession} style={styles.endButton}><Text style={styles.endText}>End session</Text></Pressable></View>}
    {status === 'listening' && <View style={styles.typeRow}><TextInput value={draft} onChangeText={setDraft} placeholder="Or type a question" placeholderTextColor="#94a3b8" style={styles.input} onSubmitEditing={sendText} returnKeyType="send" /><Pressable accessibilityRole="button" onPress={sendText} style={styles.send}><Text style={styles.sendText}>Send</Text></Pressable></View>}
    {(status === 'connecting' || status === 'listening' || status === 'speaking') && <View pointerEvents="none" accessibilityLiveRegion="polite" style={styles.liveOverlay}><View style={styles.liveCard}>{status === 'connecting' ? <ActivityIndicator size="large" color="#0e9f73" /> : <><Animated.View style={[styles.pulseRing, { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }) }], opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.65, 0.16] }) }]} /><View style={[styles.liveIcon, status === 'speaking' && styles.liveIconSpeaking]}><Text style={styles.liveIconText}>{status === 'speaking' ? '✦' : '●'}</Text></View></>}<Text style={styles.liveTitle}>{status === 'connecting' ? 'Connecting to your tutor' : status === 'speaking' ? 'Your tutor is speaking' : 'I’m listening'}</Text><Text style={styles.liveHint}>{status === 'connecting' ? 'Getting your microphone and PDF ready' : status === 'speaking' ? 'Explaining the answer from your PDF' : 'Ask a question about this document'}</Text>{status !== 'connecting' && <View style={styles.wave}>{[0, 1, 2, 3, 4, 5, 6].map((bar) => <Animated.View key={bar} style={[styles.waveBar, { height: 8 + ((bar * 7) % 13), opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }]} />)}</View>}</View></View>}
    {status === 'error' && <View pointerEvents="none" style={styles.errorOverlay}><View style={styles.errorCard}><Text style={styles.errorTitle}>Tutor isn’t connected</Text><Text style={styles.errorMessage}>{error || 'The voice session ended before listening started. Tap reconnect to try again.'}</Text></View></View>}
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb', paddingHorizontal: 18 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, back: { color: '#0f766e', fontSize: 16, fontWeight: '700', width: 48 }, heading: { color: '#10231f', fontWeight: '800', fontSize: 20 }, subtitle: { color: '#64748b', lineHeight: 20, textAlign: 'center', marginTop: 12 }, thread: { flex: 1, marginTop: 16 }, threadContent: { gap: 10, paddingVertical: 8 }, bubble: { maxWidth: '88%', alignSelf: 'flex-start', padding: 13, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e6ecef' }, userBubble: { alignSelf: 'flex-end', backgroundColor: '#0f766e', borderColor: '#0f766e' }, assistantBubble: { alignSelf: 'flex-start' }, message: { color: '#10231f', lineHeight: 21, fontSize: 14 }, userMessage: { color: '#fff' }, empty: { color: '#94a3b8', textAlign: 'center', marginTop: 40 }, error: { color: '#b91c1c', marginVertical: 8, lineHeight: 19 }, startButton: { minHeight: 54, borderRadius: 16, backgroundColor: '#0f766e', justifyContent: 'center', alignItems: 'center', marginTop: 10 }, buttonText: { color: '#fff', fontSize: 16, fontWeight: '800' }, activePanel: { borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d9e9e6', padding: 13, marginTop: 10 }, statusLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, statusText: { color: '#0f766e', fontWeight: '700' }, endButton: { alignItems: 'center', paddingVertical: 10, marginTop: 5 }, endText: { color: '#b91c1c', fontWeight: '700' }, typeRow: { flexDirection: 'row', gap: 8, marginTop: 9 }, input: { flex: 1, minHeight: 46, paddingHorizontal: 12, borderRadius: 13, backgroundColor: '#fff', borderColor: '#dce4e8', borderWidth: 1, color: '#10231f' }, send: { justifyContent: 'center', paddingHorizontal: 14, borderRadius: 13, backgroundColor: '#d9f1eb' }, sendText: { color: '#0f766e', fontWeight: '700' },
  liveOverlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' }, liveCard: { alignItems: 'center', width: '82%', maxWidth: 320, minHeight: 205, justifyContent: 'center', padding: 20, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.98)', borderWidth: 1, borderColor: '#d8e9e2', shadowColor: '#12372b', shadowOpacity: 0.16, shadowRadius: 22, shadowOffset: { width: 0, height: 8 }, elevation: 10 }, errorOverlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' }, errorCard: { width: '86%', maxWidth: 340, padding: 20, borderRadius: 22, backgroundColor: '#fff', borderWidth: 1, borderColor: '#f1d1d1', shadowColor: '#12372b', shadowOpacity: 0.14, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 10 }, errorTitle: { color: '#9f3030', textAlign: 'center', fontSize: 17, fontWeight: '800' }, errorMessage: { color: '#7e4b4b', textAlign: 'center', fontSize: 12, lineHeight: 18, marginTop: 8 }, pulseRing: { position: 'absolute', width: 86, height: 86, borderRadius: 43, backgroundColor: '#27b882' }, liveIcon: { width: 66, height: 66, borderRadius: 33, backgroundColor: '#0e9f73', alignItems: 'center', justifyContent: 'center', shadowColor: '#0b7958', shadowOpacity: 0.24, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 }, liveIconSpeaking: { backgroundColor: '#386fb5' }, liveIconText: { color: '#fff', fontSize: 21, fontWeight: '900' }, liveTitle: { color: '#19352a', fontSize: 17, fontWeight: '800', marginTop: 13 }, liveHint: { color: '#7d8b85', fontSize: 10, textAlign: 'center', marginTop: 4 }, wave: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 13, height: 22 }, waveBar: { width: 4, borderRadius: 3, backgroundColor: '#12a779' },
});
