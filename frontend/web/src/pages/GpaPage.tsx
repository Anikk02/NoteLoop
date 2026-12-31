import { useEffect, useMemo, useState } from 'react';
import { Calculator, Plus, Trash2, Loader2 } from 'lucide-react';
import { useApiQuery, insertRow, deleteRow } from '@/lib/db';
import { COUNTRY_GRADE_POINTS, computeGpa } from '@/lib/gpa';
import type { GpaCourseRow } from '@/lib/types';
import Modal from '@/components/Modal';
import EmptyState from '@/components/EmptyState';
import ConfirmDialog from '@/components/ConfirmDialog';
import { useAuth } from '@/lib/auth';

export default function GpaPage() {
  const { user } = useAuth();
  const { data: programs, refetch: refetchPrograms, error: programError, loading: programsLoading } = useApiQuery<{id:string;name:string;country:string}>('study_programs', '*', { column:'created_at', ascending:true });
  const { data: courses, loading, refetch } = useApiQuery<GpaCourseRow>('gpa_courses', '*', {
    column: 'created_at',
    ascending: true,
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [credits, setCredits] = useState('3');
  const [grade, setGrade] = useState('A');
  const [country, setCountry] = useState<'US' | 'IN'>(user?.country || 'US');
  const [programId, setProgramId] = useState(''); const [programName, setProgramName] = useState('');
  const [semester, setSemester] = useState('Semester 1');
  const gradeOptions = Object.keys(COUNTRY_GRADE_POINTS[country]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GpaCourseRow | null>(null);
  useEffect(() => { if (user?.country) setCountry(user.country); }, [user?.country]);
  useEffect(() => { if (!programId && programs?.length) { setProgramId(programs[0].id); setCountry(programs[0].country as 'US'|'IN'); } }, [programId, programs]);
  const activeProgram = programs?.find(p => p.id === programId);

  const programCourses = (courses ?? []).filter(c => c.program_id === programId);
  const gpa = useMemo(() => computeGpa(programCourses, country), [courses, country, programId]);
  const totalCredits = useMemo(() => programCourses.reduce((s, c) => s + c.credits, 0), [courses, programId]);
  const semesters = useMemo(() => {
    const groups = new Map<string, GpaCourseRow[]>();
    for (const course of programCourses) {
      const key = course.semester || 'Semester 1';
      groups.set(key, [...(groups.get(key) ?? []), course]);
    }
    return [...groups.entries()].map(([semester, semesterCourses]) => ({
      semester,
      courses: semesterCourses,
      credits: semesterCourses.reduce((sum, course) => sum + Number(course.credits), 0),
      gpa: computeGpa(programCourses, country, semester),
    }));
  }, [courses, country, programId]);

  const scale = country === 'IN' ? 10 : 4;
  const normalizedGpa = gpa / scale;
  const gpaLabel = normalizedGpa >= .925 ? 'Excellent' : normalizedGpa >= .825 ? 'Very good' : normalizedGpa >= .75 ? 'Good' : normalizedGpa >= .5 ? 'Satisfactory' : 'Needs improvement';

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
      country: activeProgram?.country || country,
      program_id: programId,
      semester: semester.trim() || 'Unassigned',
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

  const addProgram = async () => { const value=programName.trim(); if(!value)return; const {error}=await insertRow('study_programs',{name:value,country:user?.country||country,degree:''}); if(error)return setSaveError(error); setProgramName(''); await refetchPrograms(); };

  const handleDelete = async (id: string) => {
    await deleteRow('gpa_courses', id);
    await refetch();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-fade-up">
      {/* GPA display */}
      <div className="flex flex-col items-center rounded-3xl bg-gradient-to-br from-ink-800 to-ink-900 p-6 text-center text-white shadow-lift sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-ink-400">Cumulative GPA · {country === 'IN' ? 'India' : 'USA'} · / {country === 'IN' ? '10.00' : '4.00'}</p>
        <p className="mt-2 font-display text-5xl font-bold tabular-nums sm:text-6xl">{gpa.toFixed(2)}</p>
        <p className="mt-1 text-sm text-brand-300">{gpaLabel}</p>
        <p className="mt-4 text-xs text-ink-400">
          {totalCredits} credits across {courses?.length ?? 0} courses
        </p>
      </div>

      {semesters.length > 0 && <section className="grid gap-3 sm:grid-cols-2">{semesters.map((item) => <div key={item.semester} className="rounded-2xl border border-ink-100 bg-white p-4 shadow-card"><p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{item.semester}</p><p className="mt-1 text-2xl font-bold text-ink-900">{item.gpa.toFixed(2)} <span className="text-sm font-medium text-ink-400">/ {country === 'IN' ? '10' : '4'}</span></p></div>)}</section>}

      <div className="flex justify-end">
        <button
          onClick={() => setModalOpen(true)} disabled={!programId}
          className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" /> Add course
        </button>
      </div>
      <section className="rounded-2xl border border-ink-100 bg-white p-4 shadow-card"><label className="label-base" htmlFor="gpa-program">Program / degree</label><select id="gpa-program" className="input-base mt-1" value={programId} onChange={e=>{setProgramId(e.target.value);const p=programs?.find(x=>x.id===e.target.value);if(p)setCountry(p.country as 'US'|'IN');}}><option value="">{programsLoading?'Loading programs…':programs?.length?'Choose a program':'No program saved yet'}</option>{(programs??[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>{programError&&<p className="mt-2 text-sm text-red-600">Could not load programs: {programError}. Restart backend after applying migrations.</p>}<div className="mt-3 flex flex-col gap-2 sm:flex-row"><input className="input-base flex-1" placeholder="Add another program" value={programName} onChange={e=>setProgramName(e.target.value)}/><button className="button-secondary shrink-0" onClick={()=>void addProgram()}>Add</button></div></section>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-ink-400" />
        </div>
      ) : programCourses.length === 0 ? (
        <EmptyState
          icon={Calculator}
          title="No courses added"
          message="Add your courses with their credits and grades to calculate your GPA automatically."
          actionLabel="Add your first course"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <>
          <div className="space-y-2.5 md:hidden">
            {programCourses.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-3 rounded-2xl border border-ink-100 bg-white p-4 shadow-card">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink-900">{c.name}</p>
                  <p className="mt-0.5 text-xs text-ink-500">
                    {c.semester || 'Semester 1'} · {c.credits} cr · {(COUNTRY_GRADE_POINTS[(c.country as 'US' | 'IN') || 'US'][c.letter_grade] ?? 0).toFixed(1)} pts
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-ink-100 px-2.5 py-1 text-xs font-semibold text-ink-700">{c.letter_grade}</span>
                <button
                  onClick={() => setDeleteTarget(c)}
                  className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-500"
                  aria-label={`Delete ${c.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="hidden space-y-4 md:block">
            {semesters.map((group) => (
              <section key={group.semester} className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
                  <div>
                    <h3 className="text-sm font-bold text-ink-900">{group.semester}</h3>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {group.courses.length} {group.courses.length === 1 ? 'course' : 'courses'} · {group.credits} credits
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">Semester GPA</p>
                    <p className="text-lg font-bold text-ink-900 tabular-nums">
                      {group.gpa.toFixed(2)} <span className="text-xs font-medium text-ink-400">/ {country === 'IN' ? '10' : '4'}</span>
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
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
                      {group.courses.map((c) => (
                        <tr key={c.id} className="group border-b border-ink-50 transition last:border-0 hover:bg-ink-50/60">
                          <td className="px-5 py-3.5 font-medium text-ink-900">{c.name}</td>
                          <td className="px-5 py-3.5 text-ink-600">{c.credits}</td>
                          <td className="px-5 py-3.5">
                            <span className="rounded-full bg-ink-100 px-2.5 py-1 text-xs font-semibold text-ink-700">{c.letter_grade}</span>
                          </td>
                          <td className="px-5 py-3.5 tabular-nums text-ink-600">
                            {(COUNTRY_GRADE_POINTS[(c.country as 'US' | 'IN') || 'US'][c.letter_grade] ?? 0).toFixed(1)}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              onClick={() => setDeleteTarget(c)}
                              className="rounded-lg p-1.5 text-ink-300 transition hover:bg-red-50 hover:text-red-500"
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
              </section>
            ))}
          </div>
        </>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add course">
        <div className="space-y-4">
          <div>
            <label className="label-base" htmlFor="course-name">Course name</label>
            <input id="course-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Calculus II" className="input-base" autoFocus />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><label className="label-base" htmlFor="course-country">Country / scale</label><select id="course-country" className="input-base" value={country} onChange={(e) => { const next = e.target.value as 'US' | 'IN'; setCountry(next); setGrade(Object.keys(COUNTRY_GRADE_POINTS[next])[0]); }}><option value="US">USA · 4.0</option><option value="IN">India · 10.0</option></select></div>
            <div><label className="label-base" htmlFor="course-semester">Semester</label><input id="course-semester" value={semester} onChange={(e) => setSemester(e.target.value)} className="input-base" placeholder="e.g. Fall 2026" /></div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label-base" htmlFor="course-credits">Credits</label>
              <input id="course-credits" type="number" min="0.5" step="0.5" value={credits} onChange={(e) => setCredits(e.target.value)} className="input-base" />
            </div>
            <div>
              <label className="label-base" htmlFor="course-grade">Grade</label>
              <select id="course-grade" value={grade} onChange={(e) => setGrade(e.target.value)} className="input-base">
                {gradeOptions.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
          </div>
          {saveError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{saveError}</p>}
          <button
            onClick={() => void handleAdd()}
            disabled={!name.trim() || saving || !programId}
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
