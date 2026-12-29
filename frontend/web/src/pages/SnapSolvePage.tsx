import { useState } from 'react';
import { Camera, Check, Loader2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import FormattedAnswer from '@/components/FormattedAnswer';

async function postJson(path: string, body: unknown) {
  const response = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || 'Request failed.');
  return payload;
}

export default function SnapSolvePage() {
  const [imageAnswer, setImageAnswer] = useState('');
  const [imageSaved, setImageSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const solveImage = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
        reader.onerror = () => reject(new Error('Could not read this image.'));
        reader.readAsDataURL(file);
      });
      const result = await postJson('/api/study/solve-image', {
        image_base64: data,
        mime_type: file.type || 'image/jpeg',
      });
      setImageAnswer(result.answer);
      setImageSaved(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not solve this image.');
    } finally {
      setBusy(false);
    }
  };

  const saveImageAnswer = async () => {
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
    <div className="mx-auto max-w-3xl space-y-5 animate-fade-up">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-emerald-600">VISUAL TUTOR</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-ink-900">Snap to solve</h1>
        <p className="mt-1 text-sm text-ink-500">Upload or photograph a handwritten problem, diagram, or board notes for a formatted step-by-step explanation.</p>
      </header>

      <section className="space-y-4 rounded-3xl border border-ink-100 bg-white p-6 shadow-card">
        <label className="button-primary w-fit cursor-pointer">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          {busy ? 'Reading image…' : 'Take or choose photo'}
          <input
            className="hidden"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => {
              void solveImage(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </label>
        {!!error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </section>

      {imageAnswer && (
        <section className="space-y-4 rounded-3xl border border-ink-100 bg-white p-6 shadow-card">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-ink-900">Step-by-step explanation</h2>
            <button onClick={() => void saveImageAnswer()} disabled={imageSaved} className="button-secondary">
              {imageSaved ? <><Check className="mr-1.5 inline h-4 w-4" />Saved to Notes</> : 'Save solution to Notes'}
            </button>
          </div>
          <div className="rounded-2xl bg-ink-50 p-4 text-sm leading-relaxed text-ink-800">
            <FormattedAnswer text={imageAnswer} />
          </div>
        </section>
      )}
    </div>
  );
}
