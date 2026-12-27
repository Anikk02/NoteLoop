import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Headphones, Mic, MicOff, Send, Sparkles, Volume2, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import FormattedAnswer from '@/components/FormattedAnswer';

type Status = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error';
type Line = { role: 'user' | 'assistant'; text: string };
const LIVE_URL = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained';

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

export default function VoiceTutorModal({ open, documentId, title, onClose }: { open: boolean; documentId: string; title: string; onClose: () => void }) {
  const socketRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const assistantTextRef = useRef('');
  const transcriptRef = useRef('');
  const sessionRef = useRef(false);
  const [status, setStatus] = useState<Status>('idle');
  const [messages, setMessages] = useState<Line[]>([]);
  const [draft, setDraft] = useState('');
  const [question, setQuestion] = useState('');
  const [error, setError] = useState('');

  const stopMic = useCallback(async () => {
    processorRef.current?.disconnect(); processorRef.current = null;
    sourceRef.current?.disconnect(); sourceRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop()); streamRef.current = null;
    if (contextRef.current && contextRef.current.state !== 'closed') await contextRef.current.close();
    contextRef.current = null;
  }, []);

  const startMic = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access requires HTTPS or localhost in a supported browser.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const context = new AudioContext({ sampleRate: 16000 });
    const source = context.createMediaStreamSource(stream);
    const processor = context.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (event) => {
      const socket = socketRef.current;
      if (!sessionRef.current || !socket || socket.readyState !== WebSocket.OPEN) return;
      const pcm = encodePcm(event.inputBuffer.getChannelData(0));
      socket.send(JSON.stringify({ realtimeInput: { mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: pcm }] } }));
    };
    source.connect(processor); processor.connect(context.destination);
    streamRef.current = stream; contextRef.current = context; sourceRef.current = source; processorRef.current = processor;
    setStatus('listening');
  }, []);

  const closeSession = useCallback(() => {
    sessionRef.current = false;
    socketRef.current?.close(); socketRef.current = null;
    void stopMic();
    window.speechSynthesis?.cancel();
    setStatus('idle');
  }, [stopMic]);

  useEffect(() => {
    if (!open) closeSession();
    return () => closeSession();
  }, [open, closeSession]);

  const startSession = async () => {
    if (status === 'connecting' || status === 'listening' || status === 'speaking') return;
    setError(''); setStatus('connecting');
    try {
      if (!documentId) throw new Error('Select a PDF before starting the tutor.');
      const response = await apiFetch('/api/live/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ document_id: documentId }) });
      const body = await response.json();
      if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : `Could not create a live session (${response.status}).`);
      if (typeof body.token !== 'string' || typeof body.model !== 'string') throw new Error('The backend returned an incomplete Gemini Live session.');
      const socket = new WebSocket(`${LIVE_URL}?access_token=${encodeURIComponent(body.token)}`);
      socketRef.current = socket;
      socket.onopen = () => socket.send(JSON.stringify({ setup: { model: `models/${body.model}`, generationConfig: { responseModalities: ['TEXT'] }, inputAudioTranscription: {} } }));
      socket.onmessage = (event) => {
        let data: any;
        try { data = JSON.parse(String(event.data)); } catch { return; }
        if (data.setupComplete) {
          sessionRef.current = true;
          void startMic().catch((reason) => { setError(reason instanceof Error ? reason.message : 'Microphone could not start.'); setStatus('error'); });
          return;
        }
        const server = data.serverContent;
        if (!server) return;
        if (server.inputTranscription?.text) {
          transcriptRef.current += server.inputTranscription.text;
          setDraft(transcriptRef.current);
          if (server.inputTranscription.finished) {
            if (transcriptRef.current.trim()) setMessages((current) => [...current, { role: 'user', text: transcriptRef.current.trim() }]);
            transcriptRef.current = ''; setDraft(''); setStatus('thinking');
          }
        }
        const text = server.modelTurn?.parts?.map((part: { text?: string }) => part.text || '').join('') || '';
        if (text) { assistantTextRef.current += text; setDraft(assistantTextRef.current); setStatus('thinking'); }
        if (server.turnComplete && assistantTextRef.current) {
          const answer = assistantTextRef.current;
          assistantTextRef.current = ''; setDraft(''); setMessages((current) => [...current, { role: 'assistant', text: answer }]);
          void stopMic().then(() => {
            if (!sessionRef.current) return;
            if (!window.speechSynthesis) { setStatus('listening'); void startMic().catch(() => setStatus('error')); return; }
            setStatus('speaking');
            const utterance = new SpeechSynthesisUtterance(answer);
            utterance.rate = 0.98;
            utterance.onend = () => { if (sessionRef.current) void startMic().catch((reason) => { setError(reason instanceof Error ? reason.message : 'Microphone could not restart.'); setStatus('error'); }); };
            utterance.onerror = () => { if (sessionRef.current) void startMic().catch(() => setStatus('error')); };
            window.speechSynthesis.speak(utterance);
          });
        }
      };
      socket.onerror = () => { sessionRef.current = false; setError('Could not connect to Gemini Live. Check backend access and network connection.'); setStatus('error'); };
      socket.onclose = () => { if (socketRef.current === socket && sessionRef.current) { sessionRef.current = false; setError('The Gemini Live session ended.'); setStatus('error'); } };
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not start the tutor.'); setStatus('error'); }
  };

  const sendText = () => {
    const text = question.trim(); const socket = socketRef.current;
    if (!text || !socket || socket.readyState !== WebSocket.OPEN) return;
    setMessages((current) => [...current, { role: 'user', text }]); setQuestion(''); setStatus('thinking');
    void stopMic();
    socket.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } }));
  };

  if (!open) return null;
  const statusText: Record<Status, string> = { idle: 'Ready when you are', connecting: 'Connecting to your tutor', listening: 'I’m listening', thinking: 'Thinking through your question', speaking: 'Your tutor is speaking', error: 'Tutor disconnected' };
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-ink-950/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="AI voice tutor">
    <div className="relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-white/70 bg-white shadow-2xl">
      <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-700">AI voice tutor</p><h2 className="truncate text-base font-bold text-ink-900">{title}</h2></div><button type="button" onClick={() => { closeSession(); onClose(); }} className="rounded-xl p-2 text-ink-400 hover:bg-ink-50" aria-label="Close tutor"><X className="h-5 w-5" /></button></div>
      <div className="flex flex-col items-center px-6 pb-5 pt-6">
        <div className={`relative flex h-28 w-28 items-center justify-center rounded-full transition-colors ${status === 'speaking' ? 'bg-sky-100 text-sky-700' : status === 'error' ? 'bg-red-100 text-red-600' : 'bg-brand-50 text-brand-700'}`}>
          {(status === 'listening' || status === 'thinking' || status === 'speaking') && <span className={`absolute inset-0 animate-ping rounded-full ${status === 'speaking' ? 'bg-sky-300/30' : 'bg-brand-300/25'}`} />}
          {status === 'speaking' ? <Volume2 className="relative h-10 w-10" /> : status === 'listening' ? <Mic className="relative h-10 w-10" /> : status === 'error' ? <MicOff className="relative h-10 w-10" /> : status === 'connecting' || status === 'thinking' ? <Activity className="relative h-10 w-10 animate-pulse" /> : <Headphones className="relative h-10 w-10" />}
        </div>
        <h3 className="mt-4 text-xl font-bold text-ink-900">{statusText[status]}</h3>
        <p className="mt-1 text-center text-sm text-ink-500">{status === 'listening' ? 'Ask a question about this PDF.' : status === 'speaking' ? 'Your answer is grounded in the selected document.' : status === 'thinking' ? 'One moment while I prepare a clear answer.' : status === 'error' ? error : 'Talk through the ideas in your study document.'}</p>
      </div>
      <div className="min-h-28 flex-1 space-y-2 overflow-y-auto border-y border-ink-100 bg-ink-50/60 px-4 py-3">
        {messages.length === 0 && <div className="flex h-full min-h-20 flex-col items-center justify-center text-center text-xs text-ink-400"><Sparkles className="mb-2 h-5 w-5 text-brand-400" />Your conversation will appear here.</div>}
        {messages.map((message, index) => <div key={`${index}-${message.role}`} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${message.role === 'user' ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md border border-ink-100 bg-white text-ink-800'}`}>{message.role === 'assistant' ? <FormattedAnswer text={message.text} /> : message.text}</div></div>)}
        {!!draft && <div className="flex justify-start"><div className="max-w-[85%] rounded-2xl rounded-bl-md border border-ink-100 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-ink-700"><FormattedAnswer text={draft} /></div></div>}
      </div>
      {error && status === 'error' && <p className="px-4 pt-3 text-center text-xs text-red-600">{error}</p>}
      <div className="space-y-2 p-4">
        {status === 'idle' || status === 'error' ? <button type="button" onClick={() => void startSession()} className="w-full rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-700">{status === 'error' ? 'Reconnect tutor' : 'Start voice tutor'}</button> : <div className="flex gap-2"><input value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') sendText(); }} placeholder="Or type a question…" className="input-base flex-1" disabled={status === 'connecting'} /><button type="button" onClick={sendText} disabled={!question.trim() || status === 'connecting'} className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white disabled:opacity-40" aria-label="Send question"><Send className="h-4 w-4" /></button></div>}
        {status !== 'idle' && <button type="button" onClick={() => { closeSession(); if (status === 'error') setError(''); }} className="w-full rounded-xl px-4 py-2 text-xs font-semibold text-ink-500 hover:bg-ink-50">End session</button>}
      </div>
    </div>
  </div>;
}
