import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { createAudioPlaylist, useAudioStream, requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import FormattedAnswer from '@/components/FormattedAnswer';

type Line = { role: 'user' | 'assistant'; text: string };
type TutorStatus = 'idle' | 'connecting' | 'listening' | 'speaking' | 'paused' | 'error';
const LIVE_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';
const TURN_RESUME_TIMEOUT_MS = 120000;

function voiceTutorNoteTitle(text: string) {
  const snippet = text.replace(/[#*_`>]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!snippet) return 'Voice tutor answer';
  return snippet.length > 60 ? `${snippet.slice(0, 57).trimEnd()}…` : snippet;
}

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
  const clean = encoded.replace(/\s+/g, '');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes = new Uint8Array(Math.floor(clean.length * 3 / 4) - (clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0));
  let output = 0;
  for (let index = 0; index < clean.length; index += 4) {
    const a = alphabet.indexOf(clean[index]);
    const b = alphabet.indexOf(clean[index + 1]);
    const c = clean[index + 2] === '=' ? 0 : alphabet.indexOf(clean[index + 2]);
    const d = clean[index + 3] === '=' ? 0 : alphabet.indexOf(clean[index + 3]);
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    if (output < bytes.length) bytes[output++] = (a << 2) | (b >> 4);
    if (output < bytes.length) bytes[output++] = ((b & 15) << 4) | (c >> 2);
    if (output < bytes.length) bytes[output++] = ((c & 3) << 6) | d;
  }
  return bytes;
}

function pcmWavBase64(chunks: Uint8Array[], sampleRate: number) {
  const rawLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const pcmLength = rawLength - (rawLength % 2);
  const wav = new Uint8Array(44 + pcmLength);
  const view = new DataView(wav.buffer);
  const writeAscii = (offset: number, value: string) => { for (let index = 0; index < value.length; index++) wav[offset + index] = value.charCodeAt(index); };
  writeAscii(0, 'RIFF'); view.setUint32(4, 36 + pcmLength, true); writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); writeAscii(36, 'data'); view.setUint32(40, pcmLength, true);
  let offset = 44;
  let remaining = pcmLength;
  for (const chunk of chunks) {
    if (remaining <= 0) break;
    const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
    wav.set(slice, offset);
    offset += slice.length;
    remaining -= slice.length;
  }
  return toBase64(wav);
}

async function setPlaybackAudioMode() {
  await setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording: false,
    shouldRouteThroughEarpiece: false,
    interruptionMode: 'doNotMix',
  }).catch(() => undefined);
}

async function writeWavSegment(chunks: Uint8Array[], sampleRate: number) {
  const cacheDirectory = FileSystem.cacheDirectory;
  if (!cacheDirectory) throw new Error('Audio cache is unavailable on this device.');
  const uri = `${cacheDirectory}gemini-live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.wav`;
  await FileSystem.writeAsStringAsync(uri, pcmWavBase64(chunks, sampleRate), { encoding: FileSystem.EncodingType.Base64 });
  return uri;
}

function redactSecretText(text: string) {
  return text
    .replace(/AIza[\w-]+/g, '[redacted]')
    .replace(/auth_tokens\/[\w-]+/g, '[redacted]')
    .replace(/access_token=[^&\s]+/g, 'access_token=[redacted]');
}

function decodeUtf8(bytes: Uint8Array) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, Math.min(index + 0x8000, bytes.length)));
  }
  return decodeURIComponent(escape(binary));
}

function parseSocketPayload(data: unknown): Record<string, any> | null {
  if (typeof data === 'string') return JSON.parse(data) as Record<string, any>;
  if (data instanceof ArrayBuffer) return JSON.parse(decodeUtf8(new Uint8Array(data))) as Record<string, any>;
  if (ArrayBuffer.isView(data)) return JSON.parse(decodeUtf8(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))) as Record<string, any>;
  return null;
}

export default function LiveTutor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { speechLocale, t } = useI18n();
  const socketRef = useRef<WebSocket | null>(null);
  const cleanupPlaybackRef = useRef<(() => void) | null>(null);
  const responseRef = useRef('');
  const responseAudioRef = useRef<Uint8Array[]>([]);
  const pendingBytesRef = useRef(0);
  const pendingWritesRef = useRef(0);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());
  const lastFlushedTextLenRef = useRef(0);
  const micWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const micFramesRef = useRef(0);
  const lastLevelAtRef = useRef(0);
  const turnCompleteRef = useRef(false);
  const hadAudioInTurnRef = useRef(false);
  const outputSampleRateRef = useRef(24000);
  const finishingRef = useRef(false);
  const outputStartedRef = useRef(false);
  const transcriptRef = useRef('');
  const activeRef = useRef(false);
  const setupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armResumeTimerRef = useRef<(() => void) | null>(null);
  const statusRef = useRef<TutorStatus>('idle');
  const [status, setStatus] = useState<TutorStatus>('idle');
  const [connectHint, setConnectHint] = useState('Getting your microphone and PDF ready');
  const [messages, setMessages] = useState<Line[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [savedAnswerIndexes, setSavedAnswerIndexes] = useState<number[]>([]);
  const [savingAnswerIndex, setSavingAnswerIndex] = useState<number | null>(null);
  const [micState, setMicState] = useState<'waiting' | 'active' | 'hearing' | 'silent'>('waiting');
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => { statusRef.current = status; }, [status]);

  const clearResumeTimer = useCallback(() => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = null;
  }, []);

  const onAudio = useCallback((buffer: { data: ArrayBuffer | ArrayBufferView; sampleRate?: number }) => {
    const socket = socketRef.current;
    if (!activeRef.current || !socket || socket.readyState !== WebSocket.OPEN) return;
    const raw = buffer?.data;
    if (!raw) return;
    const bytes = ArrayBuffer.isView(raw)
      ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)
      : new Uint8Array(raw);
    if (!bytes.length) return;
    micFramesRef.current += 1;
    const now = Date.now();
    if (now - lastLevelAtRef.current >= 250) {
      lastLevelAtRef.current = now;
      let peak = 0;
      const sampleLimit = Math.min(bytes.length - 1, 1600);
      for (let i = 0; i < sampleLimit; i += 2) {
        const lo = bytes[i];
        const hi = bytes[i + 1];
        let val = (hi << 8) | lo;
        if (val >= 0x8000) val -= 0x10000;
        const abs = val < 0 ? -val : val;
        if (abs > peak) peak = abs;
      }
      if (peak > 450) {
        setMicState('hearing');
        if (statusRef.current === 'listening') armResumeTimerRef.current?.();
        else clearResumeTimer();
      } else {
        setMicState('active');
      }
    }
    const rate = Number(buffer.sampleRate) || 16000;
    const audio = toBase64(bytes);
    socket.send(JSON.stringify({ realtimeInput: { audio: { mimeType: `audio/pcm;rate=${rate}`, data: audio } } }));
  }, [clearResumeTimer]);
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

  const startMic = useCallback(async (expectedSocket?: WebSocket) => {
    const permission = await requestRecordingPermissionsAsync();
    if (expectedSocket && socketRef.current !== expectedSocket) return;
    if (!permission.granted) throw new Error('Microphone permission is required for the voice tutor.');
    if (micWatchdogRef.current) clearTimeout(micWatchdogRef.current);
    micWatchdogRef.current = null;
    micFramesRef.current = 0;
    setMicState('waiting');
    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: true,
      shouldRouteThroughEarpiece: false,
      interruptionMode: 'doNotMix',
    }).catch(() => undefined);
    activeRef.current = true;
    await stream.start();
    if (expectedSocket && socketRef.current !== expectedSocket) {
      activeRef.current = false;
      try { await stream.stop(); } catch { /* stream may already be stopped */ }
      return;
    }
    setStatus('listening');
    micWatchdogRef.current = setTimeout(() => {
      if (activeRef.current && micFramesRef.current === 0) {
        setMicState('silent');
      }
    }, 2000);
  }, [stream]);

  const stopMic = useCallback(async () => {
    if (micWatchdogRef.current) clearTimeout(micWatchdogRef.current);
    micWatchdogRef.current = null;
    activeRef.current = false;
    try { await stream.stop(); } catch { /* stream may already be stopped */ }
  }, [stream]);

  const endSession = useCallback(() => {
    if (setupTimerRef.current) clearTimeout(setupTimerRef.current);
    setupTimerRef.current = null;
    clearResumeTimer();
    void stopMic();
    socketRef.current?.close();
    socketRef.current = null;
    cleanupPlaybackRef.current?.();
    cleanupPlaybackRef.current = null;
    pendingWritesRef.current = 0;
    lastFlushedTextLenRef.current = 0;
    responseAudioRef.current = [];
    pendingBytesRef.current = 0;
    turnCompleteRef.current = false;
    hadAudioInTurnRef.current = false;
    Speech.stop();
    setError('');
    setStatus('idle');
  }, [stopMic, clearResumeTimer]);

  const armResumeTimer = useCallback(() => {
    clearResumeTimer();
    resumeTimerRef.current = setTimeout(() => {
      resumeTimerRef.current = null;
      if (statusRef.current !== 'listening') return;
      void stopMic();
      statusRef.current = 'paused';
      setStatus('paused');
      setMicState('silent');
    }, TURN_RESUME_TIMEOUT_MS);
  }, [clearResumeTimer, stopMic]);

  useEffect(() => {
    armResumeTimerRef.current = armResumeTimer;
  }, [armResumeTimer]);

  const resumeListening = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || statusRef.current !== 'paused') return;
    setError('');
    void startMic(socket).then(() => {
      if (socketRef.current === socket) armResumeTimer();
    }).catch((reason) => {
      if (socketRef.current !== socket) return;
      setError(redactSecretText(reason instanceof Error ? reason.message : 'Could not restart microphone.'));
      statusRef.current = 'paused';
      setStatus('paused');
    });
  }, [armResumeTimer, startMic]);

  useEffect(() => () => {
    if (setupTimerRef.current) clearTimeout(setupTimerRef.current);
    setupTimerRef.current = null;
    clearResumeTimer();
    activeRef.current = false;
    try { void stream.stop(); } catch { /* screen is closing */ }
    socketRef.current?.close();
    socketRef.current = null;
    cleanupPlaybackRef.current?.();
    cleanupPlaybackRef.current = null;
    Speech.stop();
  }, [stream, clearResumeTimer]);

  const begin = async () => {
    if (status === 'connecting' || status === 'listening' || status === 'speaking') return;
    setConnectHint('Preparing your tutor session…');
    statusRef.current = 'connecting';
    setStatus('connecting');
    setError('');
    clearResumeTimer();
    cleanupPlaybackRef.current?.();
    cleanupPlaybackRef.current = null;
    try {
      if (!id) throw new Error('Select a PDF before starting the tutor.');
      const body = await (await apiFetch('/api/live/session', { method: 'POST', body: JSON.stringify({ document_id: id }) })).json();
      if (!body?.token || !body?.model) throw new Error('The backend returned an incomplete Gemini Live session.');
      setConnectHint('Session created. Opening live connection…');
      const modelName = String(body.model).startsWith('models/') ? String(body.model) : `models/${body.model}`;
      responseRef.current = ''; responseAudioRef.current = []; pendingBytesRef.current = 0; pendingWritesRef.current = 0; writeChainRef.current = Promise.resolve(); lastFlushedTextLenRef.current = 0; turnCompleteRef.current = false; hadAudioInTurnRef.current = false; finishingRef.current = false; outputStartedRef.current = false; outputSampleRateRef.current = 24000;
      const socket = new WebSocket(`${LIVE_URL}?access_token=${encodeURIComponent(body.token)}`);
      socket.binaryType = 'arraybuffer';
      socketRef.current = socket;
      setupTimerRef.current = setTimeout(() => {
        if (socketRef.current !== socket) return;
        setError('Tutor setup timed out. Please reconnect.');
        statusRef.current = 'error';
        setStatus('error');
        socket.close();
      }, 25000);
      socket.onopen = () => {
        if (socketRef.current !== socket) return;
        setConnectHint('Connected. Finalizing tutor session…');
        socket.send(JSON.stringify({ setup: { model: modelName, generationConfig: { responseModalities: ['AUDIO'] }, inputAudioTranscription: {}, outputAudioTranscription: {} } }));
      };

      let playlist: ReturnType<typeof createAudioPlaylist> | null = null;
      let playlistSubscription: { remove: () => void } | null = null;
      const segmentUris: string[] = [];
      let segmentCount = 0;
      let bufferedMs = 0;
      let playlistStarted = false;
      let playlistEnded = false;
      let carryByte: number | null = null;

      function resetPlayback() {
        playlistSubscription?.remove();
        playlistSubscription = null;
        if (playlist) {
          const target = playlist;
          playlist = null;
          try { target.pause(); } catch { /* already released */ }
          try { target.clear(); } catch { /* already released */ }
          try { target.destroy(); } catch { /* already released */ }
          try { target.release(); } catch { /* already released */ }
        }
        for (const uri of segmentUris.splice(0)) {
          void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
        }
        segmentCount = 0;
        bufferedMs = 0;
        playlistStarted = false;
        playlistEnded = false;
        carryByte = null;
      }
      cleanupPlaybackRef.current = resetPlayback;

      function completeTurnIfDone() {
        if (socketRef.current !== socket) return;
        if (!turnCompleteRef.current || pendingWritesRef.current > 0 || pendingBytesRef.current > 0 || finishingRef.current) return;
        if (segmentCount > 0 && (!playlistStarted || !playlistEnded)) return;
        finishingRef.current = true;
        void (async () => {
          const answer = responseRef.current.trim();
          if (!hadAudioInTurnRef.current && answer) {
            await setPlaybackAudioMode();
            await Speech.stop();
            await new Promise<void>((resolve) => Speech.speak(answer, { language: speechLocale, rate: 1.0, pitch: 1.0, onDone: () => resolve(), onStopped: () => resolve(), onError: () => resolve() }));
          }
          if (socketRef.current !== socket) return;
          resetPlayback();
          if (answer) setMessages((previous) => [...previous, { role: 'assistant', text: answer }]);
          responseRef.current = ''; responseAudioRef.current = []; pendingBytesRef.current = 0; lastFlushedTextLenRef.current = 0; turnCompleteRef.current = false; hadAudioInTurnRef.current = false; finishingRef.current = false; outputStartedRef.current = false; setDraft('');
          await startMic(socket).then(() => {
            if (socketRef.current === socket) armResumeTimer();
          }).catch((reason) => {
            if (socketRef.current !== socket) return;
            setError(redactSecretText(reason instanceof Error ? reason.message : 'Could not restart microphone.'));
            statusRef.current = 'error';
            setStatus('error');
          });
        })();
      }

      const ensurePlaylist = () => {
        if (playlist) return playlist;
        const created = createAudioPlaylist({ sources: [], updateInterval: 100, loop: 'none' });
        created.muted = false;
        created.volume = 1.0;
        playlist = created;
        playlistSubscription = created.addListener('playlistStatusUpdate', (status) => {
          if (socketRef.current !== socket || playlist !== created) return;
          const playbackError = (status as { error?: string | { message?: string } }).error;
          if (playbackError) {
            const message = typeof playbackError === 'string' ? playbackError : playbackError.message;
            setError(redactSecretText(message || 'Could not play tutor audio.'));
            if (!playlistEnded) {
              playlistEnded = true;
              completeTurnIfDone();
            }
            return;
          }
          if (status.didJustFinish) {
            playlistEnded = true;
            // If the stream outran the player and audio is still waiting to be written, flush and resume the playlist.
            if (pendingBytesRef.current > 0) flushPcmBatch();
            else completeTurnIfDone();
          }
        });
        return created;
      };

      const startPlaylist = () => {
        if (!playlist || playlistStarted) return;
        playlistStarted = true;
        const target = playlist;
        void setPlaybackAudioMode().then(() => {
          if (socketRef.current !== socket || playlist !== target) return;
          target.play();
        });
      };

      const addSegmentToPlaylist = (uri: string, bytes: number, rate: number) => {
        const target = ensurePlaylist();
        segmentUris.push(uri);
        segmentCount += 1;
        bufferedMs += (bytes / (rate * 2)) * 1000;
        const wasEnded = playlistEnded;
        playlistEnded = false;
        target.add({ uri });
        if (!playlistStarted) {
          // Buffer a couple of seconds first so the playlist does not run dry mid-answer.
          if (bufferedMs >= 2000 || turnCompleteRef.current) startPlaylist();
        } else if (wasEnded) {
          target.skipTo(segmentCount - 1);
          target.play();
        }
      };

      const flushPcmBatch = () => {
        if (!responseAudioRef.current.length) return;
        let chunks = responseAudioRef.current;
        responseAudioRef.current = [];
        pendingBytesRef.current = 0;
        lastFlushedTextLenRef.current = responseRef.current.length;
        // Keep 16-bit PCM sample alignment across segment boundaries.
        if (carryByte !== null) {
          const first = chunks[0];
          const merged = new Uint8Array(first.length + 1);
          merged[0] = carryByte;
          merged.set(first, 1);
          chunks = [merged, ...chunks.slice(1)];
          carryByte = null;
        }
        let byteCount = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
        if (byteCount % 2 === 1) {
          const lastChunk = chunks[chunks.length - 1];
          carryByte = lastChunk[lastChunk.length - 1];
          chunks = [...chunks.slice(0, -1), lastChunk.subarray(0, lastChunk.length - 1)];
          byteCount -= 1;
        }
        if (!byteCount) return;
        const rate = outputSampleRateRef.current;
        pendingWritesRef.current += 1;
        writeChainRef.current = writeChainRef.current
          .then(async () => {
            const uri = await writeWavSegment(chunks, rate);
            if (socketRef.current !== socket) {
              await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
              return;
            }
            addSegmentToPlaylist(uri, byteCount, rate);
          })
          .catch((err) => {
            setError(err instanceof Error ? err.message : 'Could not buffer tutor audio.');
          })
          .finally(() => {
            pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
            if (socketRef.current === socket) completeTurnIfDone();
          });
      };
      const handleMessage = (data: Record<string, any> | null) => {
        if (!data || socketRef.current !== socket) return;
        if (data.error) {
          clearResumeTimer();
          const detail = typeof data.error.message === 'string' ? data.error.message : typeof data.error.status === 'string' ? data.error.status : 'Gemini rejected the live session setup.';
          setError(redactSecretText(detail));
          statusRef.current = 'error';
          setStatus('error');
          socket.close();
          return;
        }
        if ('setupComplete' in data) {
          if (setupTimerRef.current) clearTimeout(setupTimerRef.current);
          setupTimerRef.current = null;
          setConnectHint('Connected. Starting microphone…');
          void startMic(socket).then(() => {
            if (socketRef.current === socket) armResumeTimer();
          }).catch((reason) => {
            if (socketRef.current !== socket) return;
            setError(redactSecretText(reason instanceof Error ? reason.message : 'Could not start microphone.'));
            statusRef.current = 'error';
            setStatus('error');
            socket.close();
          });
          return;
        }
        const server = data.serverContent;
        if (!server) return;
        clearResumeTimer();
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
          hadAudioInTurnRef.current = true;
          if (!outputStartedRef.current) {
            outputStartedRef.current = true;
            setStatus('speaking');
            void stopMic();
          }
          const sampleRate = Number(part.inlineData?.mimeType?.match(/rate=(\d+)/)?.[1] || 24000);
          outputSampleRateRef.current = sampleRate;
          const bytes = fromBase64(encoded);
          responseAudioRef.current.push(bytes);
          pendingBytesRef.current += bytes.length;
          const minBytes = sampleRate * 2; // about 1 second of 16-bit mono PCM
          const maxBytes = sampleRate * 5; // force a segment by about 2.5 seconds
          const pendingText = responseRef.current.slice(lastFlushedTextLenRef.current).trimEnd();
          if (pendingBytesRef.current >= minBytes && (pendingBytesRef.current >= maxBytes || /[,.;!?।]$/.test(pendingText))) {
            flushPcmBatch();
          }
        }
        if (server.turnComplete) {
          turnCompleteRef.current = true;
          void stopMic();
          if (responseRef.current.trim() || hadAudioInTurnRef.current) setStatus('speaking');
          flushPcmBatch();
          completeTurnIfDone();
        }
      };
      socket.onmessage = (event) => {
        if (typeof Blob !== 'undefined' && event.data instanceof Blob) {
          void event.data.text().then((text) => {
            try { handleMessage(JSON.parse(text) as Record<string, any>); } catch { /* ignore non-JSON frame */ }
          }).catch(() => undefined);
          return;
        }
        try { handleMessage(parseSocketPayload(event.data)); } catch { /* ignore non-JSON frame */ }
      };
      socket.onerror = () => {
        if (socketRef.current !== socket) return;
        clearResumeTimer();
        setError('Could not connect to Gemini Live. Check the backend and Gemini Live access.');
        statusRef.current = 'error';
        setStatus('error');
      };
      socket.onclose = (event) => {
        if (socketRef.current !== socket) return;
        if (setupTimerRef.current) clearTimeout(setupTimerRef.current);
        setupTimerRef.current = null;
        clearResumeTimer();
        activeRef.current = false;
        void stopMic();
        socketRef.current = null;
        cleanupPlaybackRef.current?.();
        cleanupPlaybackRef.current = null;
        if (statusRef.current === 'idle') return;
        const reason = event.reason ? redactSecretText(event.reason) : '';
        setError((previous) => previous || (reason ? `Tutor connection closed (${event.code}): ${reason}` : `Tutor connection closed (${event.code}). Check Gemini Live access and reconnect.`));
        statusRef.current = 'error';
        setStatus('error');
      };
    } catch (reason) {
      clearResumeTimer();
      cleanupPlaybackRef.current?.();
      cleanupPlaybackRef.current = null;
      setError(redactSecretText(reason instanceof Error ? reason.message : 'Could not start the voice tutor.'));
      statusRef.current = 'error';
      setStatus('error');
    }
  };

  const finishSpeakingTurn = () => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    clearResumeTimer();
    void stopMic();
    socket.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    setStatus('speaking');
    setConnectHint('Sending your question…');
  };

  const sendText = () => {
    const question = draft.trim(); const socket = socketRef.current;
    if (!question || !socket || socket.readyState !== WebSocket.OPEN) return;
    clearResumeTimer();
    setError('');
    void stopMic();
    setMessages((previous) => [...previous, { role: 'user', text: question }]); setDraft('');
    socket.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: question }] }], turnComplete: true } }));
  };

  const saveAnswerToNotes = async (index: number, text: string) => {
    if (!text.trim() || savingAnswerIndex !== null) return;
    setSavingAnswerIndex(index);
    setError('');
    try {
      await apiFetch('/api/notes', { method: 'POST', body: JSON.stringify({ title: voiceTutorNoteTitle(text), subject: 'Voice tutor', content: text, pinned: false }) });
      setSavedAnswerIndexes((previous) => previous.includes(index) ? previous : [...previous, index]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this answer to Notes.');
    } finally {
      setSavingAnswerIndex(null);
    }
  };

  return <View style={[styles.page, { paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 14) }]}>
    <View style={styles.header}><Pressable onPress={() => { endSession(); router.canGoBack() ? router.back() : router.replace('/study-chat'); }} accessibilityRole="button"><Text style={styles.back}>{t('common.back')}</Text></Pressable><Text style={styles.heading}>{t('tutor.title')}</Text><View style={{ width: 48 }} /></View>
    <Text style={styles.subtitle}>{t('tutor.subtitle')}</Text>
    <ScrollView style={styles.thread} contentContainerStyle={styles.threadContent}>
      {messages.map((message, index) => <View key={`${index}-${message.role}`} style={[styles.bubble, message.role === 'user' ? styles.userBubble : styles.assistantBubble]}>{message.role === 'assistant' ? <><FormattedAnswer text={message.text} style={styles.message} /><Pressable accessibilityRole="button" disabled={savedAnswerIndexes.includes(index) || savingAnswerIndex !== null} onPress={() => void saveAnswerToNotes(index, message.text)} style={[styles.saveNoteButton, savedAnswerIndexes.includes(index) && styles.saveNoteButtonSaved]}><Text style={styles.saveNoteText}>{savedAnswerIndexes.includes(index) ? t('common.savedToNotes') : savingAnswerIndex === index ? t('common.saving') : t('common.saveToNotes')}</Text></Pressable></> : <Text style={[styles.message, styles.userMessage]}>{message.text}</Text>}</View>)}
      {!!draft && <View style={styles.bubble}><FormattedAnswer text={draft} style={styles.message} /></View>}
      {messages.length === 0 && <Text style={styles.empty}>{t('tutor.empty')}</Text>}
    </ScrollView>
    {!!error && status !== 'error' && <Text style={styles.error}>{error}</Text>}
    {status === 'idle' || status === 'error' ? <Pressable accessibilityRole="button" onPress={() => void begin()} style={styles.startButton}><Text style={styles.buttonText}>{status === 'error' ? t('tutor.reconnect') : t('tutor.start')}</Text></Pressable> : <View style={styles.activePanel}><View style={styles.statusLine}>{status === 'connecting' && <ActivityIndicator color="#0f766e" />}<Text style={styles.statusText}>{status === 'connecting' ? t('tutor.connecting') : status === 'speaking' ? t('tutor.speaking') : status === 'paused' ? t('tutor.paused') : t('tutor.listening')}</Text></View>{status === 'paused' && <Text style={styles.pausedHint}>{t('tutor.pausedHint')}</Text>}<View style={styles.activeActions}>{status === 'listening' && <Pressable accessibilityRole="button" onPress={finishSpeakingTurn} style={styles.doneButton}><Text style={styles.doneText}>Done speaking</Text></Pressable>}{status === 'paused' && <Pressable accessibilityRole="button" onPress={resumeListening} style={styles.doneButton}><Text style={styles.doneText}>{t('tutor.resumeListening')}</Text></Pressable>}<Pressable accessibilityRole="button" onPress={endSession} style={styles.endButton}><Text style={styles.endText}>{t('tutor.end')}</Text></Pressable></View></View>}
    {(status === 'listening' || status === 'paused') && <View style={styles.typeRow}><TextInput value={draft} onChangeText={setDraft} placeholder={t('tutor.typePlaceholder')} placeholderTextColor="#94a3b8" style={styles.input} onSubmitEditing={sendText} returnKeyType="send" /><Pressable accessibilityRole="button" onPress={sendText} style={styles.send}><Text style={styles.sendText}>{t('common.send')}</Text></Pressable></View>}
    {(status === 'connecting' || status === 'listening' || status === 'speaking') && <View pointerEvents="none" accessibilityLiveRegion="polite" style={styles.liveOverlay}><View style={styles.liveCard}>{status === 'connecting' ? <ActivityIndicator size="large" color="#0e9f73" /> : <View style={styles.liveOrbWrap}><Animated.View style={[styles.pulseRing, { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }) }], opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.65, 0.16] }) }]} /><View style={[styles.liveIcon, status === 'speaking' && styles.liveIconSpeaking]}><Text style={styles.liveIconText}>{status === 'speaking' ? '✦' : '●'}</Text></View></View>}<Text style={styles.liveTitle}>{status === 'connecting' ? t('tutor.connecting') : status === 'speaking' ? t('tutor.speaking') : t('tutor.listening')}</Text><Text style={styles.liveHint}>{status === 'connecting' ? connectHint : status === 'speaking' ? t('tutor.speakingHint') : micState === 'silent' ? 'No mic audio detected yet — check permission or type below' : micState === 'hearing' ? 'Voice detected — tap Done speaking when finished' : t('tutor.askHint')}</Text>{status !== 'connecting' && <View style={styles.wave}>{[0, 1, 2, 3, 4, 5, 6].map((bar) => <Animated.View key={bar} style={[styles.waveBar, { height: 8 + ((bar * 7) % 13), opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) }]} />)}</View>}</View></View>}
    {status === 'error' && <View pointerEvents="none" style={styles.errorOverlay}><View style={styles.errorCard}><Text style={styles.errorTitle}>{t('tutor.notConnected')}</Text><Text style={styles.errorMessage}>{error || 'The voice session ended before listening started. Tap reconnect to try again.'}</Text></View></View>}
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb', paddingHorizontal: 18 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, back: { color: '#0f766e', fontSize: 16, fontWeight: '700', width: 48 }, heading: { color: '#10231f', fontWeight: '800', fontSize: 20 }, subtitle: { color: '#64748b', lineHeight: 20, textAlign: 'center', marginTop: 12 }, thread: { flex: 1, marginTop: 16 }, threadContent: { gap: 10, paddingVertical: 8 }, bubble: { maxWidth: '88%', alignSelf: 'flex-start', padding: 13, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e6ecef' }, userBubble: { alignSelf: 'flex-end', backgroundColor: '#0f766e', borderColor: '#0f766e' }, assistantBubble: { alignSelf: 'flex-start' }, message: { color: '#10231f', lineHeight: 21, fontSize: 14 }, userMessage: { color: '#fff' }, empty: { color: '#94a3b8', textAlign: 'center', marginTop: 40 }, error: { color: '#b91c1c', marginVertical: 8, lineHeight: 19 }, startButton: { minHeight: 54, borderRadius: 16, backgroundColor: '#0f766e', justifyContent: 'center', alignItems: 'center', marginTop: 10 }, buttonText: { color: '#fff', fontSize: 16, fontWeight: '800' }, activePanel: { borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d9e9e6', padding: 13, marginTop: 10 }, statusLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, statusText: { color: '#0f766e', fontWeight: '700' }, activeActions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16, marginTop: 6 }, doneButton: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: '#e5f5ee' }, doneText: { color: '#0f766e', fontWeight: '800', fontSize: 13 }, endButton: { alignItems: 'center', paddingVertical: 8, paddingHorizontal: 10 }, endText: { color: '#b91c1c', fontWeight: '700' }, typeRow: { flexDirection: 'row', gap: 8, marginTop: 9 }, input: { flex: 1, minHeight: 46, paddingHorizontal: 12, borderRadius: 13, backgroundColor: '#fff', borderColor: '#dce4e8', borderWidth: 1, color: '#10231f' }, send: { justifyContent: 'center', paddingHorizontal: 14, borderRadius: 13, backgroundColor: '#d9f1eb' }, sendText: { color: '#0f766e', fontWeight: '700' },
  pausedHint: { color: '#64748b', fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 5, marginBottom: 2 }, saveNoteButton: { alignSelf: 'flex-start', marginTop: 9, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9, backgroundColor: '#eef6f3', borderWidth: 1, borderColor: '#d5e8df' }, saveNoteButtonSaved: { backgroundColor: '#e5f5ee', borderColor: '#8cd0b1' }, saveNoteText: { color: '#0f766e', fontSize: 11, fontWeight: '800' },
  liveOverlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' }, liveCard: { alignItems: 'center', width: '82%', maxWidth: 320, minHeight: 205, justifyContent: 'center', padding: 20, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.98)', borderWidth: 1, borderColor: '#d8e9e2', shadowColor: '#12372b', shadowOpacity: 0.16, shadowRadius: 22, shadowOffset: { width: 0, height: 8 }, elevation: 10 }, errorOverlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' }, errorCard: { width: '86%', maxWidth: 340, padding: 20, borderRadius: 22, backgroundColor: '#fff', borderWidth: 1, borderColor: '#f1d1d1', shadowColor: '#12372b', shadowOpacity: 0.14, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 10 }, errorTitle: { color: '#9f3030', textAlign: 'center', fontSize: 17, fontWeight: '800' }, errorMessage: { color: '#7e4b4b', textAlign: 'center', fontSize: 12, lineHeight: 18, marginTop: 8 }, liveOrbWrap: { width: 86, height: 86, alignItems: 'center', justifyContent: 'center' }, pulseRing: { position: 'absolute', width: 86, height: 86, borderRadius: 43, backgroundColor: '#27b882' }, liveIcon: { width: 66, height: 66, borderRadius: 33, backgroundColor: '#0e9f73', alignItems: 'center', justifyContent: 'center', shadowColor: '#0b7958', shadowOpacity: 0.24, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 3 }, liveIconSpeaking: { backgroundColor: '#386fb5' }, liveIconText: { color: '#fff', fontSize: 21, fontWeight: '900' }, liveTitle: { color: '#19352a', fontSize: 17, fontWeight: '800', marginTop: 13 }, liveHint: { color: '#7d8b85', fontSize: 10, textAlign: 'center', marginTop: 4 }, wave: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 13, height: 22 }, waveBar: { width: 4, borderRadius: 3, backgroundColor: '#12a779' },
});
