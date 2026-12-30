import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Headphones, Mic, MicOff, Send, Sparkles, Volume2, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import FormattedAnswer from '@/components/FormattedAnswer';

type Status = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'paused' | 'error';
type Line = { role: 'user' | 'assistant'; text: string };
const LIVE_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';
const TURN_RESUME_TIMEOUT_MS = 120000;

function voiceTutorNoteTitle(text: string) {
  const snippet = text.replace(/[#*_`>]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!snippet) return 'Voice tutor answer';
  return snippet.length > 60 ? `${snippet.slice(0, 57).trimEnd()}…` : snippet;
}

function encodePcm(samples: Float32Array) {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < samples.length; index++) {
    const sample = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(index * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, Math.min(index + 0x8000, bytes.length)));
  return window.btoa(binary);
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

export default function VoiceTutorModal({ open, documentId, title, onClose }: { open: boolean; documentId: string; title: string; onClose: () => void }) {
  const socketRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const playbackContextRef = useRef<AudioContext | null>(null);
  const playbackCursorRef = useRef(0);
  const pendingAudioRef = useRef(0);
  const turnCompleteRef = useRef(false);
  const hasAudioRef = useRef(false);
  const fallbackSpeechRef = useRef(false);
  const outputStartedRef = useRef(false);
  const playbackSourcesRef = useRef(new Set<AudioBufferSourceNode>());
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<AudioNode | null>(null);
  const assistantTextRef = useRef('');
  const transcriptRef = useRef('');
  const sessionRef = useRef(false);
  const setupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armResumeTimerRef = useRef<(() => void) | null>(null);
  const statusRef = useRef<Status>('idle');
  const [status, setStatus] = useState<Status>('idle');
  const [connectHint, setConnectHint] = useState('Preparing your tutor session…');
  const [messages, setMessages] = useState<Line[]>([]);
  const [draft, setDraft] = useState('');
  const [question, setQuestion] = useState('');
  const [error, setError] = useState('');
  const [savedAnswerIndexes, setSavedAnswerIndexes] = useState<number[]>([]);
  const [savingAnswerIndex, setSavingAnswerIndex] = useState<number | null>(null);

  useEffect(() => { statusRef.current = status; }, [status]);

  const clearResumeTimer = useCallback(() => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = null;
  }, []);

  const stopMic = useCallback(async () => {
    processorRef.current?.disconnect(); processorRef.current = null;
    sourceRef.current?.disconnect(); sourceRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null;
    if (contextRef.current && contextRef.current.state !== 'closed') await contextRef.current.close();
    contextRef.current = null;
  }, []);

  const startMic = useCallback(async (expectedSocket?: WebSocket) => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access requires HTTPS or localhost in a supported browser.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (expectedSocket && socketRef.current !== expectedSocket) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const context = new AudioContext({ sampleRate: 16000 });
    await context.resume();
    if (expectedSocket && socketRef.current !== expectedSocket) {
      stream.getTracks().forEach((track) => track.stop());
      if (context.state !== 'closed') await context.close();
      return;
    }
    const source = context.createMediaStreamSource(stream);
    const sendPcmChunk = (samples: Float32Array) => {
      const socket = socketRef.current;
      if (!sessionRef.current || !socket || socket.readyState !== WebSocket.OPEN) return;
      let peak = 0;
      for (let index = 0; index < samples.length; index += 1) {
        const level = Math.abs(samples[index]);
        if (level > peak) peak = level;
      }
      if (peak > 0.02) {
        if (statusRef.current === 'listening') armResumeTimerRef.current?.();
        else clearResumeTimer();
      }
      const pcm = encodePcm(samples);
      socket.send(JSON.stringify({ realtimeInput: { audio: { mimeType: 'audio/pcm;rate=16000', data: pcm } } }));
    };
    let processor: AudioNode;
    if (context.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      const workletCode = `
        class NoteLoopPcmProcessor extends AudioWorkletProcessor {
          constructor() {
            super();
            this._buffer = new Float32Array(4096);
            this._offset = 0;
          }
          process(inputs) {
            const channel = inputs[0]?.[0];
            if (!channel) return true;
            for (let i = 0; i < channel.length; i++) {
              this._buffer[this._offset++] = channel[i];
              if (this._offset >= this._buffer.length) {
                this.port.postMessage(this._buffer.slice(0));
                this._offset = 0;
              }
            }
            return true;
          }
        }
        registerProcessor('noteloop-pcm-processor', NoteLoopPcmProcessor);
      `;
      const blobUrl = URL.createObjectURL(new Blob([workletCode], { type: 'application/javascript' }));
      try {
        await context.audioWorklet.addModule(blobUrl);
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
      if (expectedSocket && socketRef.current !== expectedSocket) {
        stream.getTracks().forEach((track) => track.stop());
        if (context.state !== 'closed') await context.close();
        return;
      }
      const workletNode = new AudioWorkletNode(context, 'noteloop-pcm-processor');
      workletNode.port.onmessage = (event) => {
        if (event.data instanceof Float32Array) sendPcmChunk(event.data);
      };
      processor = workletNode;
    } else {
      const legacyProcessor = context.createScriptProcessor(4096, 1, 1);
      legacyProcessor.onaudioprocess = (event) => sendPcmChunk(event.inputBuffer.getChannelData(0));
      processor = legacyProcessor;
    }
    source.connect(processor); processor.connect(context.destination);
    streamRef.current = stream; contextRef.current = context; sourceRef.current = source; processorRef.current = processor;
    setStatus('listening');
  }, [clearResumeTimer]);

  const closeSession = useCallback(() => {
    if (setupTimerRef.current) clearTimeout(setupTimerRef.current);
    setupTimerRef.current = null;
    clearResumeTimer();
    sessionRef.current = false;
    turnCompleteRef.current = false;
    hasAudioRef.current = false;
    fallbackSpeechRef.current = false;
    outputStartedRef.current = false;
    socketRef.current?.close(); socketRef.current = null;
    void stopMic();
    playbackSourcesRef.current.forEach((source) => { try { source.stop(); } catch { /* source may already have ended */ } });
    playbackSourcesRef.current.clear();
    if (playbackContextRef.current && playbackContextRef.current.state !== 'closed') void playbackContextRef.current.close();
    playbackContextRef.current = null;
    pendingAudioRef.current = 0;
    playbackCursorRef.current = 0;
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

  useEffect(() => {
    if (!open) closeSession();
    return () => closeSession();
  }, [open, closeSession]);

  const startSession = async () => {
    if (status === 'connecting' || status === 'listening' || status === 'speaking') return;
    setError('');
    clearResumeTimer();
    setConnectHint('Preparing your tutor session…');
    statusRef.current = 'connecting';
    setStatus('connecting');
    try {
      if (!documentId) throw new Error('Select a PDF before starting the tutor.');
      const response = await apiFetch('/api/live/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ document_id: documentId }) });
      const body = await response.json();
      if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : `Could not create a live session (${response.status}).`);
      if (typeof body.token !== 'string' || typeof body.model !== 'string') throw new Error('The backend returned an incomplete Gemini Live session.');
      setConnectHint('Session created. Opening live connection…');
      const modelName = body.model.startsWith('models/') ? body.model : `models/${body.model}`;
      assistantTextRef.current = '';
      transcriptRef.current = '';
      pendingAudioRef.current = 0;
      playbackCursorRef.current = 0;
      turnCompleteRef.current = false;
      hasAudioRef.current = false;
      fallbackSpeechRef.current = false;
      outputStartedRef.current = false;
      const socket = new WebSocket(`${LIVE_URL}?access_token=${encodeURIComponent(body.token)}`);
      socket.binaryType = 'arraybuffer';
      socketRef.current = socket;
      setupTimerRef.current = setTimeout(() => {
        if (socketRef.current !== socket || sessionRef.current) return;
        setError('The tutor did not finish connecting. Please reconnect.');
        statusRef.current = 'error';
        setStatus('error');
        socket.close();
      }, 25000);
      socket.onopen = () => {
        if (socketRef.current !== socket) return;
        setConnectHint('Connected. Finalizing tutor session…');
        socket.send(JSON.stringify({ setup: { model: modelName, generationConfig: { responseModalities: ['AUDIO'] }, inputAudioTranscription: {}, outputAudioTranscription: {} } }));
      };
      const resumeMic = () => {
        void startMic().then(() => {
          if (sessionRef.current && socketRef.current === socket) armResumeTimer();
        }).catch((reason) => {
          setError(reason instanceof Error ? reason.message : 'Microphone could not restart.');
          statusRef.current = 'error';
          setStatus('error');
        });
      };
      const finishTurn = () => {
        if (!sessionRef.current || !turnCompleteRef.current || pendingAudioRef.current > 0) return;
        const answer = assistantTextRef.current.trim();
        if (!answer) { turnCompleteRef.current = false; outputStartedRef.current = false; resumeMic(); return; }
        if (!hasAudioRef.current && !fallbackSpeechRef.current && window.speechSynthesis) {
          fallbackSpeechRef.current = true;
          setStatus('speaking');
          const utterance = new SpeechSynthesisUtterance(answer);
          utterance.rate = 0.98;
          const finishFallback = () => {
            if (!sessionRef.current) return;
            fallbackSpeechRef.current = false;
            turnCompleteRef.current = false;
            assistantTextRef.current = '';
            setMessages((current) => [...current, { role: 'assistant', text: answer }]);
            setDraft('');
            resumeMic();
          };
          utterance.onend = finishFallback;
          utterance.onerror = finishFallback;
          window.speechSynthesis.speak(utterance);
          return;
        }
        assistantTextRef.current = '';
        turnCompleteRef.current = false;
        outputStartedRef.current = false;
        hasAudioRef.current = false;
        setDraft('');
        setMessages((current) => [...current, { role: 'assistant', text: answer }]);
        resumeMic();
      };
      const startPlayback = (encoded: string, mimeType?: string) => {
        hasAudioRef.current = true;
        if (!outputStartedRef.current) {
          outputStartedRef.current = true;
          setStatus('speaking');
          void stopMic();
        }
        const binary = window.atob(encoded);
        const sampleCount = Math.floor(binary.length / 2);
        if (!sampleCount) return;
        const sampleRate = Number(mimeType?.match(/rate=(\d+)/)?.[1] || 24000);
        const context = playbackContextRef.current ?? new AudioContext();
        playbackContextRef.current = context;
        void context.resume();
        const buffer = context.createBuffer(1, sampleCount, sampleRate);
        const channel = buffer.getChannelData(0);
        const view = new DataView(Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer);
        for (let index = 0; index < sampleCount; index++) channel[index] = view.getInt16(index * 2, true) / 32768;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        const startsAt = Math.max(context.currentTime + 0.02, playbackCursorRef.current);
        playbackCursorRef.current = startsAt + buffer.duration;
        pendingAudioRef.current += 1;
        playbackSourcesRef.current.add(source);
        source.onended = () => {
          playbackSourcesRef.current.delete(source);
          pendingAudioRef.current = Math.max(0, pendingAudioRef.current - 1);
          finishTurn();
        };
        source.start(startsAt);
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
          sessionRef.current = true;
          setConnectHint('Connected. Starting microphone…');
          void startMic(socket).then(() => {
            if (sessionRef.current && socketRef.current === socket) armResumeTimer();
          }).catch((reason) => {
            if (socketRef.current !== socket) return;
            setError(redactSecretText(reason instanceof Error ? reason.message : 'Microphone could not start.'));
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
            if (transcriptRef.current.trim()) setMessages((current) => [...current, { role: 'user', text: transcriptRef.current.trim() }]);
            transcriptRef.current = ''; setDraft(''); setStatus('thinking');
          }
        }
        if (server.outputTranscription?.text) assistantTextRef.current += server.outputTranscription.text;
        for (const part of server.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) startPlayback(part.inlineData.data, part.inlineData.mimeType);
        }
        if (server.turnComplete) {
          turnCompleteRef.current = true;
          if (assistantTextRef.current.trim()) setStatus('speaking');
          void stopMic();
          finishTurn();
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
        sessionRef.current = false;
        setError('Could not connect to Gemini Live. Check backend access and network connection.');
        statusRef.current = 'error';
        setStatus('error');
      };
      socket.onclose = (event) => {
        if (socketRef.current !== socket) return;
        if (setupTimerRef.current) clearTimeout(setupTimerRef.current);
        setupTimerRef.current = null;
        clearResumeTimer();
        sessionRef.current = false;
        socketRef.current = null;
        void stopMic();
        if (statusRef.current === 'error' || statusRef.current === 'idle') return;
        const reason = event.reason ? redactSecretText(event.reason) : '';
        setError(reason ? `Tutor connection closed (${event.code}): ${reason}` : `Tutor connection closed (${event.code}). Check Gemini Live access and reconnect.`);
        statusRef.current = 'error';
        setStatus('error');
      };
    } catch (reason) { clearResumeTimer(); setError(reason instanceof Error ? reason.message : 'Could not start the tutor.'); setStatus('error'); }
  };

  const sendText = () => {
    const text = question.trim(); const socket = socketRef.current;
    if (!text || !socket || socket.readyState !== WebSocket.OPEN) return;
    clearResumeTimer();
    setError('');
    setMessages((current) => [...current, { role: 'user', text }]); setQuestion(''); setStatus('thinking');
    void stopMic();
    socket.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } }));
  };

  const saveAnswerToNotes = async (index: number, text: string) => {
    if (!text.trim() || savingAnswerIndex !== null) return;
    setSavingAnswerIndex(index);
    setError('');
    try {
      const response = await apiFetch('/api/notes', {
        method: 'POST',
        body: JSON.stringify({ title: voiceTutorNoteTitle(text), subject: 'Voice tutor', content: text, pinned: false }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(typeof data.detail === 'string' ? data.detail : `Request failed (${response.status})`);
      }
      setSavedAnswerIndexes((previous) => previous.includes(index) ? previous : [...previous, index]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this answer to Notes.');
    } finally {
      setSavingAnswerIndex(null);
    }
  };

  if (!open) return null;
  const statusText: Record<Status, string> = { idle: 'Ready when you are', connecting: 'Connecting to your tutor', listening: 'I’m listening', thinking: 'Thinking through your question', speaking: 'Your tutor is speaking', paused: 'Listening paused', error: 'Tutor disconnected' };
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-ink-950/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="AI voice tutor">
    <div className="relative flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-white/70 bg-white shadow-2xl">
      <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-700">AI voice tutor</p><h2 className="truncate text-base font-bold text-ink-900">{title}</h2></div><button type="button" onClick={() => { closeSession(); onClose(); }} className="rounded-xl p-2 text-ink-400 hover:bg-ink-50" aria-label="Close tutor"><X className="h-5 w-5" /></button></div>
      <div className="flex flex-col items-center px-6 pb-5 pt-6">
        <div className={`relative flex h-28 w-28 items-center justify-center rounded-full transition-colors ${status === 'speaking' ? 'bg-sky-100 text-sky-700' : status === 'error' ? 'bg-red-100 text-red-600' : 'bg-brand-50 text-brand-700'}`}>
          {(status === 'listening' || status === 'thinking' || status === 'speaking') && <span className={`absolute inset-0 animate-ping rounded-full ${status === 'speaking' ? 'bg-sky-300/30' : 'bg-brand-300/25'}`} />}
          {status === 'speaking' ? <Volume2 className="relative h-10 w-10" /> : status === 'listening' ? <Mic className="relative h-10 w-10" /> : status === 'error' ? <MicOff className="relative h-10 w-10" /> : status === 'connecting' || status === 'thinking' ? <Activity className="relative h-10 w-10 animate-pulse" /> : <Headphones className="relative h-10 w-10" />}
        </div>
        <h3 className="mt-4 text-xl font-bold text-ink-900">{statusText[status]}</h3>
        <p className="mt-1 text-center text-sm text-ink-500">{status === 'connecting' ? connectHint : status === 'listening' ? 'Ask a question about this PDF.' : status === 'speaking' ? 'Your answer is grounded in the selected document.' : status === 'thinking' ? 'One moment while I prepare a clear answer.' : status === 'paused' ? 'No reply for 2 minutes, so the tutor stopped listening. Your transcript is still here—resume listening, type a question, or save an answer to Notes.' : status === 'error' ? error : error || 'Talk through the ideas in your study document.'}</p>
      </div>
      <div className="min-h-28 flex-1 space-y-2 overflow-y-auto border-y border-ink-100 bg-ink-50/60 px-4 py-3">
        {messages.length === 0 && <div className="flex h-full min-h-20 flex-col items-center justify-center text-center text-xs text-ink-400"><Sparkles className="mb-2 h-5 w-5 text-brand-400" />Your conversation will appear here.</div>}
        {messages.map((message, index) => <div key={`${index}-${message.role}`} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${message.role === 'user' ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md border border-ink-100 bg-white text-ink-800'}`}>{message.role === 'assistant' ? <><FormattedAnswer text={message.text} /><button type="button" disabled={savedAnswerIndexes.includes(index) || savingAnswerIndex !== null} onClick={() => void saveAnswerToNotes(index, message.text)} className={`mt-2.5 inline-flex items-center rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${savedAnswerIndexes.includes(index) ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-brand-100 bg-brand-50/70 text-brand-700 hover:bg-brand-50 disabled:opacity-60'}`}>{savedAnswerIndexes.includes(index) ? 'Saved to Notes' : savingAnswerIndex === index ? 'Saving…' : 'Save to Notes'}</button></> : message.text}</div></div>)}
        {!!draft && <div className="flex justify-start"><div className="max-w-[85%] rounded-2xl rounded-bl-md border border-ink-100 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-ink-700"><FormattedAnswer text={draft} /></div></div>}
      </div>
      {error && status !== 'idle' && status !== 'error' && <p className="px-4 pt-3 text-center text-xs text-red-600">{error}</p>}
      <div className="space-y-2 p-4">
        {status === 'idle' || status === 'error' ? <button type="button" onClick={() => void startSession()} className="w-full rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-700">{status === 'error' ? 'Reconnect tutor' : 'Start voice tutor'}</button> : <div className="flex gap-2"><input value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') sendText(); }} placeholder="Or type a question…" className="input-base flex-1" disabled={status === 'connecting'} /><button type="button" onClick={sendText} disabled={!question.trim() || status === 'connecting'} className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white disabled:opacity-40" aria-label="Send question"><Send className="h-4 w-4" /></button></div>}
        {status === 'paused' && <button type="button" onClick={resumeListening} className="w-full rounded-xl bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-100">Resume listening</button>}
        {status !== 'idle' && <button type="button" onClick={() => { closeSession(); setError(''); }} className="w-full rounded-xl px-4 py-2 text-xs font-semibold text-ink-500 hover:bg-ink-50">End session</button>}
      </div>
    </div>
  </div>;
}
