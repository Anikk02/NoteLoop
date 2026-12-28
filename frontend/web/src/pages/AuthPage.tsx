import { FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { GraduationCap, Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';

export default function AuthPage({ mode }: { mode: 'signin' | 'signup' }) {
  const { user, loading, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState(''); const [course, setCourse] = useState(''); const [occupation, setOccupation] = useState('Student'); const [country, setCountry] = useState<'US'|'IN'>('US');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!loading && user) return <Navigate to="/app" replace />;
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await (mode === 'signin' ? signIn(email, password) : signUp(email, password, { full_name: fullName, course_of_study: course, occupation, country })); navigate('/app', { replace: true }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Please try again.'); }
    finally { setBusy(false); }
  };
  const signup = mode === 'signup';
  return (
    <main className="flex min-h-screen items-center justify-center bg-ink-50 px-4 py-12">
      <section className="w-full max-w-md rounded-3xl border border-ink-100 bg-white p-7 shadow-card sm:p-9">
        <Link to="/" className="mx-auto flex w-fit items-center gap-2 text-ink-900">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white"><GraduationCap /></span>
          <span className="font-display text-xl font-bold">NoteLoop</span>
        </Link>
        <h1 className="mt-8 text-center font-display text-2xl font-bold text-ink-900">{signup ? 'Create your account' : 'Welcome back'}</h1>
        <p className="mt-2 text-center text-sm text-ink-500">{signup ? 'Your study space, synced to your account.' : 'Sign in to continue to your study space.'}</p>
        <form className="mt-7 space-y-4" onSubmit={(event) => void submit(event)}>
          {signup && <><label className="block"><span className="label-base">Name</span><input required value={fullName} onChange={e=>setFullName(e.target.value)} className="input-base mt-1" /></label><label className="block"><span className="label-base">Course / major</span><input value={course} onChange={e=>setCourse(e.target.value)} className="input-base mt-1" placeholder="e.g. Computer Science" /></label><label className="block"><span className="label-base">Country GPA scale</span><select value={country} onChange={e=>setCountry(e.target.value as 'US'|'IN')} className="input-base mt-1"><option value="US">USA · 4.0</option><option value="IN">India · 10.0</option></select></label><label className="block"><span className="label-base">Occupation</span><input value={occupation} onChange={e=>setOccupation(e.target.value)} className="input-base mt-1" /></label></>}
          <label className="block"><span className="label-base">Email</span><input autoComplete="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="input-base mt-1" placeholder="you@example.com" /></label>
          <label className="block"><span className="label-base">Password</span><input autoComplete={signup ? 'new-password' : 'current-password'} type="password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} className="input-base mt-1" placeholder="At least 8 characters" /></label>
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 font-semibold text-white hover:bg-brand-700 disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{signup ? 'Create account' : 'Sign in'}</button>
        </form>
        <p className="mt-5 text-center text-sm text-ink-500">{signup ? 'Already have an account?' : 'New to NoteLoop?'} <Link className="font-semibold text-brand-700 hover:underline" to={signup ? '/signin' : '/signup'}>{signup ? 'Sign in' : 'Create an account'}</Link></p>
      </section>
    </main>
  );
}
