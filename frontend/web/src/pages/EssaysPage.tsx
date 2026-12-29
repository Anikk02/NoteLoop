import { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, Trash2, Loader2, FileText, Plus } from 'lucide-react';
import { api, apiFetch } from '@/lib/api';
import { insertRow, useApiQuery } from '@/lib/db';
import { DEFAULT_ACADEMIC_RUBRIC, DEFAULT_EMAIL_RUBRIC, EMAIL_PRESET_RUBRICS, PRESET_RUBRICS } from '@/lib/rubricPresets';
import { wordCount, formatDateTime } from '@/lib/utils';
import type { RubricRow, CriterionScore, EssayEvaluationRow } from '@/lib/types';
import Modal from '@/components/Modal';
import ConfirmDialog from '@/components/ConfirmDialog';
import EmptyState from '@/components/EmptyState';

interface GradeState {
  scores: CriterionScore[];
  overall: number;
  strengths: string[];
  improvements: string[];
  feedback: string;
  rubricName: string;
}

export default function EssaysPage() {
  const { data: rubrics, loading: rubricsLoading, refetch: refetchRubrics } = useApiQuery<RubricRow>('rubrics', '*', {
    column: 'created_at',
    ascending: true,
  });
  const { data: evaluations, refetch: refetchEvals } = useApiQuery<EssayEvaluationRow>(
    'essay_evaluations',
    '*',
    { column: 'created_at', ascending: false }
  );

  const [kind, setKind] = useState<'essay' | 'email'>('essay');

  const allRubrics = useMemo(() => {
    const base = kind === 'email'
      ? [...EMAIL_PRESET_RUBRICS, ...(rubrics ?? [])]
      : [DEFAULT_ACADEMIC_RUBRIC, ...PRESET_RUBRICS, ...(rubrics ?? [])];
    const seen = new Set<string>();
    return base.filter((r) => {
      if (seen.has(r.id)) return false;
      seen.add(r.id);
      return true;
    });
  }, [kind, rubrics]);

  const [rubricId, setRubricId] = useState('');
  const [essayTitle, setEssayTitle] = useState('');
  const [essayText, setEssayText] = useState('');
  const [grading, setGrading] = useState(false);
  const [result, setResult] = useState<GradeState | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [checklistSaved, setChecklistSaved] = useState(false);
  const [savingChecklist, setSavingChecklist] = useState(false);

  // custom rubric modal
  const [modalOpen, setModalOpen] = useState(false);
  const [rubricName, setRubricName] = useState('');
  const [criteriaText, setCriteriaText] = useState('');
  const [rubricError, setRubricError] = useState<string | null>(null);

  const [deleteEval, setDeleteEval] = useState<EssayEvaluationRow | null>(null);

  // default to the first preset once loaded or when switching essay/email mode
  useEffect(() => {
    if (!allRubrics.some((r) => r.id === rubricId) && allRubrics.length > 0) setRubricId(allRubrics[0].id);
  }, [allRubrics, rubricId]);

  const selectedRubric = allRubrics.find((r) => r.id === rubricId);

  const handleGrade = async () => {
    if (!selectedRubric || !essayText.trim()) return;
    setGrading(true);
    setPageError(null);

    try {
      const response = await apiFetch('/api/essays/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          rubric_id: selectedRubric.id.startsWith('preset-') ? null : selectedRubric.id,
          rubric_name: selectedRubric.name,
          criteria: selectedRubric.criteria,
          essay_title: essayTitle.trim() || (kind === 'email' ? 'Untitled email' : 'Untitled essay'),
          essay_text: essayText,
        }),
      });
      const evaluation = await response.json();
      if (!response.ok) throw new Error(evaluation.detail || 'Essay grading failed.');
      setResult({
        scores: evaluation.scores,
        overall: Number(evaluation.overall_score),
        strengths: evaluation.strengths ?? [],
        improvements: evaluation.improvements ?? [],
        feedback: evaluation.feedback ?? '',
        rubricName: evaluation.rubric_name ?? selectedRubric.name,
      });
      setChecklistSaved(false);
      await refetchEvals();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Grading failed — please try again.');
    } finally {
      setGrading(false);
    }
  };

  const saveChecklist = async () => {
    if (!result || savingChecklist || checklistSaved) return;
    setSavingChecklist(true);
    const { error } = await insertRow('notes', {
      title: `${essayTitle.trim() || (kind === 'email' ? 'Email' : 'Essay')} — writing checklist`,
      subject: kind === 'email' ? 'Email feedback' : 'Essay feedback',
      content: result.improvements.map((item, index) => `${index + 1}. ${item}`).join('\n') || result.feedback,
      pinned: false,
    });
    setSavingChecklist(false);
    if (error) setPageError(error);
    else setChecklistSaved(true);
  };

  const handleCreateRubric = async () => {
    const criteria = criteriaText
      .split('\n')
      .map((line) => {
        const match = line.match(/^(.*?)[\s\-–—:]*\(?\s*(\d+)\s*(?:points?|pts?|marks?)?\s*\)?$/i);
        if (!match) return null;
        const name = match[1].trim();
        if (!name) return null;
        return { name, maxScore: parseInt(match[2], 10) || 10 };
      })
      .filter((c): c is { name: string; maxScore: number } => c !== null);

    if (!rubricName.trim() || criteria.length === 0) {
      setRubricError('Give the rubric a name and at least one criterion, e.g. "Argument strength (20)".');
      return;
    }

    const { data: inserted, error } = await api
      .from('rubrics')
      .insert({ name: rubricName.trim(), type: 'custom', criteria })
      .select()
      .single();
    if (error) {
      setRubricError(error.message);
      return;
    }
    setModalOpen(false);
    setRubricName('');
    setCriteriaText('');
    setRubricError(null);
    await refetchRubrics();
    if (inserted) setRubricId(inserted.id);
  };

  const handleDeleteEval = async (id: string) => {
    await api.from('essay_evaluations').delete().eq('id', id);
    if (result) setResult(null);
    await refetchEvals();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 animate-fade-up">
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        {/* Left: grading form */}
        <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-card md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink-900">
              <ClipboardCheck className="h-5 w-5 text-amber-500" />
              {kind === 'email' ? 'Evaluate an email' : 'Grade a new essay'}
            </h3>
            <div className="flex rounded-xl border border-ink-200 bg-ink-50 p-1">
              {(['essay', 'email'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setKind(mode);
                    setRubricId(mode === 'email' ? DEFAULT_EMAIL_RUBRIC.id : DEFAULT_ACADEMIC_RUBRIC.id);
                    setResult(null);
                    setPageError(null);
                  }}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize transition ${
                    kind === mode ? 'bg-brand-600 text-white shadow-sm' : 'text-ink-600 hover:text-ink-900'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div>
              <label className="label-base" htmlFor="rubric-select">Grading rubric</label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  id="rubric-select"
                  value={rubricId}
                  onChange={(e) => setRubricId(e.target.value)}
                  className="input-base min-w-0 flex-1"
                >
                  {allRubrics.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} {r.type === 'preset' ? '(built-in)' : '(custom)'}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setModalOpen(true)}
                  className="flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-ink-200 px-3 py-2 text-sm font-medium text-ink-700 transition hover:border-brand-400 hover:text-brand-700"
                >
                  <Plus className="h-4 w-4" /> Custom
                </button>
              </div>
              {selectedRubric && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedRubric.criteria.map((c) => (
                    <span key={c.name} className="rounded-full bg-ink-100 px-2.5 py-0.5 text-xs text-ink-600">
                      {c.name} · {c.maxScore} pts
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="label-base" htmlFor="essay-title">{kind === 'email' ? 'Email subject (optional)' : 'Essay title (optional)'}</label>
              <input
                id="essay-title"
                value={essayTitle}
                onChange={(e) => setEssayTitle(e.target.value)}
                placeholder={kind === 'email' ? 'e.g. Request for summer research internship' : 'e.g. Climate change argumentative essay'}
                className="input-base"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="label-base" htmlFor="essay-text">{kind === 'email' ? 'Email body' : 'Essay text'}</label>
                <span className="text-xs text-ink-400">{wordCount(essayText)} words</span>
              </div>
              <textarea
                id="essay-text"
                value={essayText}
                onChange={(e) => setEssayText(e.target.value)}
                rows={10}
                placeholder={kind === 'email' ? 'Paste your email draft here…' : 'Paste the essay here…'}
                className="input-base resize-y font-serif text-[15px] leading-relaxed"
              />
            </div>

            {pageError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{pageError}</p>
            )}

            <button
              onClick={() => void handleGrade()}
              disabled={grading || !essayText.trim() || !selectedRubric}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-40 active:scale-[0.99]"
            >
              {grading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardCheck className="h-4 w-4" />}
              {grading ? 'Evaluating against rubric…' : kind === 'email' ? 'Evaluate email' : 'Grade essay'}
            </button>
          </div>
        </section>

        {/* Right: latest result */}
        <section>
          {result ? (
            <GradeResultCard result={result} onSaveChecklist={() => void saveChecklist()} checklistSaved={checklistSaved} savingChecklist={savingChecklist} />
          ) : evaluations && evaluations.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-500">
                Recent evaluations
              </h3>
              {evaluations.slice(0, 5).map((ev) => (
                <div key={ev.id} className="group rounded-2xl border border-ink-100 bg-white p-4 shadow-card transition hover:shadow-lift">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${ev.kind === 'email' ? 'bg-violet-50 text-violet-700' : 'bg-amber-50 text-amber-700'}`}>
                          {ev.kind === 'email' ? 'Email' : 'Essay'}
                        </span>
                        <p className="truncate text-sm font-semibold text-ink-900">{ev.essay_title}</p>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-500">
                        {ev.rubric_name} · {ev.word_count} words · {formatDateTime(ev.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                          ev.overall_score >= 85
                            ? 'bg-emerald-50 text-emerald-700'
                            : ev.overall_score >= 70
                              ? 'bg-sky-50 text-sky-700'
                              : ev.overall_score >= 50
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-red-50 text-red-600'
                        }`}
                      >
                        {ev.overall_score}
                      </span>
                      <button
                        onClick={() => setDeleteEval(ev)}
                        className="rounded-lg p-1.5 text-ink-400 opacity-80 transition hover:bg-red-50 hover:text-red-500 md:opacity-0 md:group-hover:opacity-100"
                        aria-label="Delete evaluation"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={FileText}
              title="No evaluations yet"
              message="Pick a rubric, paste an essay, and NoteLoop will score each criterion with feedback."
            />
          )}
        </section>
      </div>

      {/* Rubric library */}
      <section className="rounded-2xl border border-ink-100 bg-white p-5 shadow-card md:p-6">
        <h3 className="font-display text-lg font-semibold text-ink-900">Rubric library</h3>
        <p className="mt-1 text-sm text-ink-500">
          Built-in IELTS and TOEFL rubrics are always available. Custom rubrics you add appear here too.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rubricsLoading && <Loader2 className="h-5 w-5 animate-spin text-ink-400" />}
          {allRubrics.map((r) => (
            <div key={r.id} className="rounded-xl border border-ink-100 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-ink-900">{r.name}</p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    r.type === 'preset' ? 'bg-sky-50 text-sky-600' : 'bg-brand-50 text-brand-700'
                  }`}
                >
                  {r.type}
                </span>
              </div>
              <ul className="mt-2 space-y-1">
                {r.criteria.map((c) => (
                  <li key={c.name} className="flex items-center justify-between text-xs text-ink-600">
                    <span className="truncate">{c.name}</span>
                    <span className="ml-2 shrink-0 font-medium text-ink-400">{c.maxScore} pts</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Custom rubric modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create custom rubric">
        <div className="space-y-4">
          <div>
            <label className="label-base" htmlFor="rubric-name">Rubric name</label>
            <input
              id="rubric-name"
              value={rubricName}
              onChange={(e) => setRubricName(e.target.value)}
              placeholder="e.g. Professor Smith's History Rubric"
              className="input-base"
            />
          </div>
          <div>
            <label className="label-base" htmlFor="criteria-text">Criteria — one per line with max points</label>
            <textarea
              id="criteria-text"
              value={criteriaText}
              onChange={(e) => setCriteriaText(e.target.value)}
              rows={6}
              placeholder={'Argument strength (20)\nEvidence & sources (20)\nWriting clarity (10)'}
              className="input-base resize-y"
            />
          </div>
          {rubricError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{rubricError}</p>}
          <button
            onClick={() => void handleCreateRubric()}
            className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700"
          >
            Save rubric
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteEval !== null}
        onClose={() => setDeleteEval(null)}
        onConfirm={() => deleteEval && void handleDeleteEval(deleteEval.id)}
        title="Delete evaluation?"
        message={`The evaluation for "${deleteEval?.essay_title}" will be permanently removed.`}
      />
    </div>
  );
}

function GradeResultCard({ result, onSaveChecklist, checklistSaved, savingChecklist }: { result: GradeState; onSaveChecklist: () => void; checklistSaved: boolean; savingChecklist: boolean }) {
  return (
    <div className="space-y-4 animate-fade-up">
      <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-card md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-ink-900">Evaluation result</h3>
          <span className="text-xs text-ink-400">{result.rubricName}</span>
        </div>
        <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <div
            className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl font-display text-2xl font-bold ${
              result.overall >= 85
                ? 'bg-emerald-50 text-emerald-700'
                : result.overall >= 70
                  ? 'bg-sky-50 text-sky-700'
                  : result.overall >= 50
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-red-50 text-red-600'
            }`}
          >
            {result.overall}
          </div>
          <p className="text-sm leading-relaxed text-ink-600">{result.feedback}</p>
        </div>

        <div className="mt-5 space-y-3">
          {result.scores.map((s) => (
            <div key={s.name}>
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-ink-800">{s.name}</span>
                <span className="text-ink-500">
                  {s.score} / {s.maxScore}
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-100">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    s.score / s.maxScore >= 0.7 ? 'bg-emerald-500' : s.score / s.maxScore >= 0.45 ? 'bg-amber-500' : 'bg-red-400'
                  }`}
                  style={{ width: `${(s.score / s.maxScore) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {(result.strengths.length > 0 || result.improvements.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {result.strengths.length > 0 && (
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4">
              <h4 className="text-sm font-semibold text-emerald-800">Strengths</h4>
              <ul className="mt-2 space-y-1.5">
                {result.strengths.map((s, i) => (
                  <li key={i} className="text-xs leading-relaxed text-emerald-900">• {s}</li>
                ))}
              </ul>
            </div>
          )}
          {result.improvements.length > 0 && (
            <div className="rounded-2xl border border-amber-100 bg-amber-50/50 p-4">
              <h4 className="text-sm font-semibold text-amber-800">Areas for improvement</h4>
              <ul className="mt-2 space-y-1.5">
                {result.improvements.map((s, i) => (
                  <li key={i} className="text-xs leading-relaxed text-amber-900">• {s}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <button onClick={onSaveChecklist} disabled={checklistSaved || savingChecklist} className="w-full rounded-xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-700 transition hover:bg-brand-100 disabled:opacity-60">{checklistSaved ? 'Saved to Notes' : savingChecklist ? 'Saving checklist…' : 'Save improvement checklist to Notes'}</button>
    </div>
  );
}
