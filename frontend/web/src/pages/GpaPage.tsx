import { useMemo, useState } from 'react';
import { Calculator, Plus, Trash2, Loader2 } from 'lucide-react';
import { useApiQuery, insertRow, deleteRow } from '@/lib/db';
import { GRADE_OPTIONS, GRADE_POINTS, computeGpa } from '@/lib/gpa';
import type { GpaCourseRow } from '@/lib/types';
import Modal from '@/components/Modal';
import EmptyState from '@/components/EmptyState';
import ConfirmDialog from '@/components/ConfirmDialog';

export default function GpaPage() {
  const { data: courses, loading, refetch } = useApiQuery<GpaCourseRow>('gpa_courses', '*', {
    column: 'created_at',
    ascending: true,
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [credits, setCredits] = useState('3');
  const [grade, setGrade] = useState('A');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GpaCourseRow | null>(null);

  const gpa = useMemo(() => computeGpa(courses ?? []), [courses]);
  const totalCredits = useMemo(() => (courses ?? []).reduce((s, c) => s + c.credits, 0), [courses]);

  const gpaLabel =
    gpa >= 3.7 ? 'Excellent' : gpa >= 3.3 ? 'Very good' : gpa >= 3.0 ? 'Good' : gpa >= 2.0 ? 'Satisfactory' : 'Needs improvement';

  const handleAdd = async () => {
    const creditNum = parseFloat(credits);
    if (!name.trim() || isNaN(creditNum) || creditNum <= 0) {
      setSaveError('Enter a course name and a positive number of credits.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    const { error } = await insertRow('gpa_courses', {
      name: name.trim(),
      credits: creditNum,
      letter_grade: grade,
    });
    setSaving(false);
    if (error) {
      setSaveError(error);
      return;
    }
    setModalOpen(false);
    setName('');
    setCredits('3');
    setGrade('A');
    await refetch();
  };

  const handleDelete = async (id: string) => {
    await deleteRow('gpa_courses', id);
    await refetch();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-fade-up">
      {/* GPA display */}
      <div className="flex flex-col items-center rounded-3xl bg-gradient-to-br from-ink-800 to-ink-900 p-8 text-white shadow-lift">
        <p className="text-xs font-semibold uppercase tracking-widest text-ink-400">Cumulative GPA</p>
        <p className="mt-2 font-display text-6xl font-bold tabular-nums">{gpa.toFixed(2)}</p>
        <p className="mt-1 text-sm text-brand-300">{gpaLabel}</p>
        <p className="mt-4 text-xs text-ink-400">
          {totalCredits} credits across {courses?.length ?? 0} courses
        </p>
      </div>

      <div className="flex justify-end">
        <button
          onClick={() => setModalOpen(true)}
          className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" /> Add course
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-ink-400" />
        </div>
      ) : (courses?.length ?? 0) === 0 ? (
        <EmptyState
          icon={Calculator}
          title="No courses added"
          message="Add your courses with their credits and grades to calculate your GPA automatically."
          actionLabel="Add your first course"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink-100 text-left text-xs uppercase tracking-wide text-ink-500">
                <th className="px-5 py-3 font-semibold">Course</th>
                <th className="px-5 py-3 font-semibold">Credits</th>
                <th className="px-5 py-3 font-semibold">Grade</th>
                <th className="px-5 py-3 font-semibold">Points</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {courses!.map((c) => (
                <tr key={c.id} className="group border-b border-ink-50 transition last:border-0 hover:bg-ink-50/60">
                  <td className="px-5 py-3.5 font-medium text-ink-900">{c.name}</td>
                  <td className="px-5 py-3.5 text-ink-600">{c.credits}</td>
                  <td className="px-5 py-3.5">
                    <span className="rounded-full bg-ink-100 px-2.5 py-1 text-xs font-semibold text-ink-700">{c.letter_grade}</span>
                  </td>
                  <td className="px-5 py-3.5 tabular-nums text-ink-600">
                    {(GRADE_POINTS[c.letter_grade] ?? 0).toFixed(1)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      onClick={() => setDeleteTarget(c)}
                      className="rounded-lg p-1.5 text-ink-300 opacity-0 transition hover:bg-red-50 hover:text-red-500 group-hover:opacity-100"
                      aria-label={`Delete ${c.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add course">
        <div className="space-y-4">
          <div>
            <label className="label-base" htmlFor="course-name">Course name</label>
            <input id="course-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Calculus II" className="input-base" autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-base" htmlFor="course-credits">Credits</label>
              <input id="course-credits" type="number" min="0.5" step="0.5" value={credits} onChange={(e) => setCredits(e.target.value)} className="input-base" />
            </div>
            <div>
              <label className="label-base" htmlFor="course-grade">Grade</label>
              <select id="course-grade" value={grade} onChange={(e) => setGrade(e.target.value)} className="input-base">
                {GRADE_OPTIONS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
          </div>
          {saveError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{saveError}</p>}
          <button
            onClick={() => void handleAdd()}
            disabled={!name.trim() || saving}
            className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Add course'}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && void handleDelete(deleteTarget.id)}
        title="Remove course?"
        message={`"${deleteTarget?.name}" will be removed from the GPA calculation.`}
      />
    </div>
  );
}
