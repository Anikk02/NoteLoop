import { useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, Camera, Check, Loader2, Square, Volume2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiQuery } from '@/lib/db';
import type { DocumentRow, NoteRow } from '@/lib/types';
import FormattedAnswer from '@/components/FormattedAnswer';

type Source = { id: string; title: string; type: 'document' | 'note' };

function detectSpeechLocale(text: string, fallbackLang?: string): string {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (fallbackLang === 'bn') return 'bn-IN';
  if (fallbackLang === 'hi') return 'hi-IN';
  return 'en-US';
}

function splitSpeechChunks(text: string, maxLen = 180): string[] {
  const sentences = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[।.!?])\s+/)
    .filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if ((current + ' ' + sentence).trim().length <= maxLen) {
      current = (current + ' ' + sentence).trim();
    } else {
      if (current) chunks.push(current);
      if (sentence.length <= maxLen) {
        current = sentence;
      } else {
        for (let i = 0; i < sentence.length; i += maxLen) {
          chunks.push(sentence.slice(i, i + maxLen));
        }
        current = '';
      }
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

export default function AudioRecapPage() {
  const { user } = useAuth();
  const { data: docs } = useApiQuery<DocumentRow>('documents', 'id,title,content', { column: 'created_at', ascending: false });
  const { data: notes } = useApiQuery<NoteRow>('notes', '*', { column: 'updated_at', ascending: false });
  const sources = useMemo<Source[]>(
    () => [
      ...(docs ?? []).map((d) => ({ id: d.id, title: d.title, type: 'document' as const })),
      ...(notes ?? []).map((n) => ({ id: n.id, title: n.title, type: 'note' as const })),
    ],
    [docs, notes],
  );
  const [sourceKey, setSourceKey] = useState('');
  const source = sources.find((item) => `${item.type}:${item.id}` === sourceKey) ?? sources[0];
  const [recapTitle, setRecapTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [saved, setSaved] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const speechSessionRef = useRef(0);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (!sourceKey && sources[0]) setSourceKey(`${sources[0].type}:${sources[0].id}`);
  }, [sourceKey, sources]);

  useEffect(() => () => {
    speechSessionRef.current += 1;
    utteranceRef.current = null;
    window.speechSynthesis?.cancel();
  }, []);

  const runSummary = async () => {
    if (!source) return;
    setBusy(true);
    setError('');
    try {
      window.speechSynthesis?.cancel();
      setSpeaking(false);
      const result = await postJson('/api/study/summary', { source_type: source.type, source_id: source.id });
      setRecapTitle(result.title || source.title);
      setSummary(result.summary);
      setSaved(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create summary.');
    } finally {
      setBusy(false);
    }
  };

  const summarizeImage = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      window.speechSynthesis?.cancel();
      setSpeaking(false);
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(new Error('Could not read this image.'));
        reader.readAsDataURL(file);
      });
      const result = await postJson('/api/study/summary-image', { image_base64: data, mime_type: file.type || 'image/jpeg' });
      setRecapTitle(result.title || 'Photo recap');
      setSummary(result.summary);
      setSaved(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create a recap from this image.');
    } finally {
      setBusy(false);
    }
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

  const toggleSpeech = () => {
    if (!summary || !window.speechSynthesis) return;
    if (speaking) {
      speechSessionRef.current += 1;
      utteranceRef.current = null;
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    setError('');
    const sessionId = ++speechSessionRef.current;
    window.speechSynthesis.cancel();

    const locale = detectSpeechLocale(summary, user?.preferred_language);
    const langPrefix = locale.split('-')[0];
    const voices = window.speechSynthesis.getVoices();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(`${langPrefix}-`) || v.lang.toLowerCase() === langPrefix);

    const chunks = splitSpeechChunks(summary);
    if (!chunks.length) return;

    setSpeaking(true);
    let index = 0;

    const speakNext = () => {
      if (speechSessionRef.current !== sessionId) return;
      if (index >= chunks.length) {
        utteranceRef.current = null;
        setSpeaking(false);
        return;
      }
      const utterance = new SpeechSynthesisUtterance(chunks[index++]);
      utterance.lang = matchedVoice?.lang || locale;
      if (matchedVoice) utterance.voice = matchedVoice;
      utterance.rate = 1.0;
      utterance.onend = () => {
        if (speechSessionRef.current !== sessionId) return;
        speakNext();
      };
      utterance.onerror = (event) => {
        if (speechSessionRef.current !== sessionId) return;
        if (event.error === 'interrupted' || event.error === 'canceled') return;
        utteranceRef.current = null;
        setSpeaking(false);
        setError(
          !matchedVoice && langPrefix !== 'en'
            ? `Your browser does not have a ${langPrefix === 'bn' ? 'Bengali' : 'Hindi'} text-to-speech voice installed. Try the mobile app or install a ${langPrefix === 'bn' ? 'Bengali' : 'Hindi'} system voice.`
            : 'Audio playback could not start in this browser.',
        );
      };
      utteranceRef.current = utterance;
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utterance);
    };

    // Delay slightly after cancel() so Chromium does not cancel the newly queued utterance
    window.setTimeout(speakNext, 60);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 animate-fade-up">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-sky-600">LISTEN & REVIEW</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-ink-900">Audio recap</h1>
        <p className="mt-1 text-sm text-ink-500">Get a short spoken summary from any document, note, or whiteboard photo.</p>
      </header>

      <section className="space-y-3 rounded-3xl border border-ink-100 bg-white p-6 shadow-card">
        <h2 className="text-base font-bold text-ink-900">Scan a photo</h2>
        <p className="text-xs text-ink-500">Capture a whiteboard, slide, or notes page to generate a spoken recap.</p>
        <label className="button-primary w-fit cursor-pointer">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          {busy ? 'Reading image…' : 'Take or choose photo'}
          <input
            className="hidden"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => {
              void summarizeImage(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </label>
      </section>

      <section className="space-y-4 rounded-3xl border border-ink-100 bg-white p-6 shadow-card">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-500">Or pick a study source</label>
          <select value={sourceKey} onChange={(event) => setSourceKey(event.target.value)} className="input-base">
            {sources.map((item) => (
              <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>
                {item.type === 'document' ? 'DOC' : 'Note'} · {item.title}
              </option>
            ))}
          </select>
        </div>
        <button onClick={() => void runSummary()} disabled={busy || !source} className="button-primary">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <AudioLines className="h-4 w-4" />} Make audio recap
        </button>
        {!!error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </section>

      {summary && (
        <section className="space-y-4 rounded-3xl border border-ink-100 bg-white p-6 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-ink-900">{recapTitle || 'Your recap'}</h2>
            <div className="flex gap-2">
              <button onClick={toggleSpeech} className={speaking ? 'rounded-xl bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-100' : 'button-secondary'}>
                {speaking ? <><Square className="mr-1.5 inline h-4 w-4" />Stop</> : <><Volume2 className="mr-1.5 inline h-4 w-4" />Play recap</>}
              </button>
              <button onClick={() => void saveToNotes()} disabled={saved} className="button-secondary">
                {saved ? <><Check className="mr-1.5 inline h-4 w-4" />Saved to Notes</> : 'Save to Notes'}
              </button>
            </div>
          </div>
          <div className="text-sm leading-relaxed text-ink-700">
            <FormattedAnswer text={summary} />
          </div>
        </section>
      )}
    </div>
  );
}
