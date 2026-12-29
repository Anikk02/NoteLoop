import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';

const GRADE_POINTS: Record<string, Record<string, number>> = { US: { 'A+': 4, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, F: 0 }, IN: { O: 10, 'A+': 9, A: 8, 'B+': 7, B: 6, C: 5, P: 4, F: 0 } };
type Course = { id: string; name: string; credits: number; letter_grade: string; country: string; semester: string; program_id: string | null };
type Program = { id: string; name: string; country: 'US'|'IN' };

export default function Gpa() {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useI18n();
  const [courses, setCourses] = useState<Course[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]); const [programId, setProgramId] = useState(''); const [programName, setProgramName] = useState('');
  const [name, setName] = useState('');
  const [credits, setCredits] = useState('3');
  const [grade, setGrade] = useState('A');
  const [country, setCountry] = useState<'US' | 'IN'>('US');
  const [semester, setSemester] = useState('Semester 1');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const [courseResponse,programResponse]=await Promise.all([apiFetch('/api/gpa_courses?order_by=created_at%3Aasc'),apiFetch('/api/study_programs?order_by=created_at%3Aasc')]);const rows=await courseResponse.json();const list=await programResponse.json();setCourses(rows);setPrograms(list);if(!programId&&list.length){setProgramId(list[0].id);setCountry(list[0].country);} }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not load your courses.'); }
    finally { setLoading(false); }
  }, [programId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (user?.country) setCountry(user.country); }, [user?.country]);

  const totals = useMemo(() => {
    const selected = courses.filter(c => c.program_id === programId);
    const points = selected.reduce((sum, course) => sum + Number(course.credits) * (GRADE_POINTS[country][course.letter_grade] ?? 0), 0);
    const selectedCredits = selected.reduce((sum, c) => sum + Number(c.credits), 0);
    return { credits: selectedCredits, gpa: selectedCredits ? points / selectedCredits : 0, scale: country === 'IN' ? 10 : 4 };
  }, [courses, country, programId]);
  const normalizedGpa = totals.gpa / totals.scale;
  const selectedCourses = courses.filter(c => c.program_id === programId);
  const label = normalizedGpa >= .925 ? 'Excellent standing' : normalizedGpa >= .825 ? 'Very good progress' : normalizedGpa >= .75 ? 'Good progress' : normalizedGpa >= .5 ? 'Satisfactory' : selectedCourses.length ? 'Keep building' : 'Your semester starts here';

  const addCourse = async () => {
    const parsedCredits = Number(credits);
    if (!name.trim() || !Number.isFinite(parsedCredits) || parsedCredits <= 0) { setError('Enter a course name and positive credits.'); return; }
    setSaving(true); setError('');
    try {
      await apiFetch('/api/gpa_courses', { method: 'POST', body: JSON.stringify({ name: name.trim(), credits: parsedCredits, letter_grade: grade, country, program_id: programId, semester: semester.trim() || 'Unassigned' }) });
      setName(''); setCredits('3'); setGrade('A'); await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add this course.'); }
    finally { setSaving(false); }
  };
  const addProgram=async()=>{if(!programName.trim())return;try{const r=await apiFetch('/api/study_programs',{method:'POST',body:JSON.stringify({name:programName.trim(),country:user?.country||'US',degree:''})});const created=await r.json();if(!r.ok)throw Error(created.detail);setPrograms(p=>[...p,...created]);setProgramId(created[0].id);setCountry(created[0].country);setProgramName('');}catch(e){setError(e instanceof Error?e.message:'Could not add program.');}};
  const removeCourse = async (id: string) => {
    try { await apiFetch(`/api/gpa_courses?id=${encodeURIComponent(id)}`, { method: 'DELETE' }); setCourses((current) => current.filter((course) => course.id !== id)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not remove this course.'); }
  };

  return <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} style={styles.back}><Text style={styles.backArrow}>‹</Text><Text style={styles.backText}>{t('app.space')}</Text></Pressable>
    <View style={styles.titleRow}><View style={styles.titleIcon}><Text style={styles.titleIconText}>∑</Text></View><View><Text style={styles.title}>{t('gpa.title')}</Text><Text style={styles.subtitle}>{t('gpa.subtitle')}</Text></View></View>
    <View style={styles.hero}><Text style={styles.heroEyebrow}>CUMULATIVE GPA · {country === 'IN' ? 'INDIA' : 'USA'}</Text><View style={styles.gpaRow}><Text style={styles.gpaNumber}>{totals.gpa.toFixed(2)}</Text><Text style={styles.gpaScale}>/ {totals.scale}.00</Text></View><Text style={styles.gpaLabel}>{label}</Text><View style={styles.heroRule} /><View style={styles.heroStats}><View><Text style={styles.heroStatValue}>{totals.credits}</Text><Text style={styles.heroStatLabel}>CREDITS</Text></View><View style={styles.heroStatDivider} /><View><Text style={styles.heroStatValue}>{selectedCourses.length}</Text><Text style={styles.heroStatLabel}>COURSES</Text></View></View></View>

    {Array.from(new Set(courses.filter(c => c.program_id === programId).map(c => c.semester || 'Semester 1'))).map(semesterName => { const entries = courses.filter(c => c.program_id === programId && (c.semester || 'Semester 1') === semesterName); const cr = entries.reduce((sum,c)=>sum+Number(c.credits),0); const pts = entries.reduce((sum,c)=>sum+Number(c.credits)*(GRADE_POINTS[country][c.letter_grade]??0),0); return <View key={semesterName} style={{backgroundColor:'#fff',padding:12,borderRadius:14,marginTop:10}}><Text style={{fontWeight:'800',color:'#18332a'}}>{semesterName}</Text><Text style={{color:'#71827a',marginTop:3}}>Semester GPA: {cr?(pts/cr).toFixed(2):'0.00'} / {country==='IN'?'10':'4'}</Text></View>; })}
    <View style={styles.form}><Text style={styles.formTitle}>Program · {programs.find(p=>p.id===programId)?.name || 'Choose a program'}</Text><View style={styles.gradeChoices}>{programs.map(p=><Pressable key={p.id} onPress={()=>{setProgramId(p.id);setCountry(p.country);}} style={[styles.gradeOption,programId===p.id&&styles.gradeSelected]}><Text style={[styles.gradeOptionText,programId===p.id&&styles.gradeSelectedText]}>{p.name}</Text></Pressable>)}</View><TextInput value={programName} onChangeText={setProgramName} placeholder="Add another program" placeholderTextColor="#9aa7a1" style={[styles.nameInput,{marginTop:8}]} /><Pressable onPress={()=>void addProgram()} style={styles.addButton}><Text style={styles.addButtonText}>＋ Add program</Text></Pressable><Text style={styles.formTitle}>Add a subject · {country === 'IN' ? 'India 10-point scale' : 'USA 4-point scale'}</Text><TextInput value={semester} onChangeText={setSemester} placeholder="Semester (e.g. Fall 2026)" placeholderTextColor="#9aa7a1" style={styles.nameInput} /><TextInput value={name} onChangeText={setName} placeholder="Subject name" placeholderTextColor="#9aa7a1" style={styles.nameInput} />
      <View style={styles.fields}><View style={styles.field}><Text style={styles.fieldLabel}>CREDITS</Text><TextInput value={credits} onChangeText={setCredits} keyboardType="decimal-pad" placeholder="3" placeholderTextColor="#9aa7a1" style={styles.creditsInput} /></View><View style={[styles.field, styles.gradeField]}><Text style={styles.fieldLabel}>GRADE</Text><View style={styles.gradeChoices}>{Object.keys(GRADE_POINTS[country]).map((option) => <Pressable key={option} onPress={() => setGrade(option)} style={[styles.gradeOption, grade === option && styles.gradeSelected]}><Text style={[styles.gradeOptionText, grade === option && styles.gradeSelectedText]}>{option}</Text></Pressable>)}</View></View></View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" disabled={!name.trim() || saving || !programId} onPress={() => void addCourse()} style={[styles.addButton, (!name.trim() || saving || !programId) && styles.disabled]}>{saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.addButtonText}>{t('gpa.addCourse')}</Text>}</Pressable>
    </View>

    <View style={styles.courseHeader}><Text style={styles.courseTitle}>{t('gpa.yourCourses')}</Text>{loading && <ActivityIndicator size="small" color="#0f766e" />}</View>
    {!loading && courses.length === 0 && <View style={styles.empty}><Text style={styles.emptyTitle}>No courses yet</Text><Text style={styles.emptyText}>Add a course above to start calculating your GPA.</Text></View>}
    {courses.filter(c => c.program_id === programId).map((course) => <View key={course.id} style={styles.courseCard}><View style={styles.courseAvatar}><Text style={styles.courseAvatarText}>{course.name.trim().charAt(0).toUpperCase()}</Text></View><View style={styles.courseCopy}><Text numberOfLines={1} style={styles.courseName}>{course.name}</Text><Text style={styles.courseMeta}>{course.semester} · {course.credits} credits · {GRADE_POINTS[country][course.letter_grade]?.toFixed(1) ?? '0.0'} grade points</Text></View><View style={styles.courseGrade}><Text style={styles.courseGradeText}>{course.letter_grade}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${course.name}`} onPress={() => void removeCourse(course.id)} style={styles.removeButton}><Text style={styles.removeText}>×</Text></Pressable></View>)}
    <Text style={styles.note}>Grade points use your account country scale.</Text>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb' }, content: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 42 }, back: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7 }, backArrow: { color: '#0f766e', fontSize: 26, lineHeight: 29 }, backText: { color: '#71827a', fontWeight: '800', fontSize: 9, letterSpacing: 1.3 }, titleRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 19 }, titleIcon: { width: 49, height: 49, borderRadius: 16, backgroundColor: '#e2efff', alignItems: 'center', justifyContent: 'center' }, titleIconText: { color: '#316ba2', fontSize: 27, fontWeight: '800' }, title: { color: '#132c24', fontSize: 23, fontWeight: '800' }, subtitle: { color: '#7c8984', fontSize: 12, marginTop: 3 },
  hero: { marginTop: 18, borderRadius: 22, padding: 18, backgroundColor: '#172e26' }, heroEyebrow: { color: '#a7c9bc', fontSize: 9, letterSpacing: 1.8, fontWeight: '800' }, gpaRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 3 }, gpaNumber: { color: '#fff', fontSize: 48, lineHeight: 54, fontWeight: '800', letterSpacing: -1.5 }, gpaScale: { color: '#9bb8ab', fontSize: 13, fontWeight: '600', marginLeft: 5 }, gpaLabel: { color: '#81d4b6', fontSize: 12, fontWeight: '700', marginTop: 1 }, heroRule: { height: 1, backgroundColor: 'rgba(255,255,255,0.13)', marginTop: 13 }, heroStats: { flexDirection: 'row', alignItems: 'center', marginTop: 11 }, heroStatValue: { color: '#fff', fontSize: 15, fontWeight: '800' }, heroStatLabel: { color: '#a7c9bc', fontSize: 8, letterSpacing: 1.1, fontWeight: '800', marginTop: 1 }, heroStatDivider: { width: 1, height: 26, backgroundColor: 'rgba(255,255,255,0.16)', marginHorizontal: 22 },
  form: { marginTop: 12, padding: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e7ece9', borderRadius: 19 }, formTitle: { color: '#1d352c', fontSize: 14, fontWeight: '800', marginBottom: 9 }, nameInput: { minHeight: 43, borderRadius: 11, borderWidth: 1, borderColor: '#e1e8e4', paddingHorizontal: 11, color: '#1d352c', fontSize: 12 }, fields: { flexDirection: 'row', gap: 10, marginTop: 11 }, field: { width: 72 }, fieldLabel: { color: '#82918a', letterSpacing: 1, fontSize: 8, fontWeight: '800', marginBottom: 5 }, creditsInput: { minHeight: 38, borderRadius: 10, borderWidth: 1, borderColor: '#e1e8e4', textAlign: 'center', color: '#1d352c', fontSize: 12 }, gradeField: { flex: 1 }, gradeChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 }, gradeOption: { minWidth: 31, height: 29, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#f3f6f4', paddingHorizontal: 5 }, gradeSelected: { backgroundColor: '#0f766e' }, gradeOptionText: { color: '#697971', fontSize: 9, fontWeight: '700' }, gradeSelectedText: { color: '#fff' }, error: { color: '#b91c1c', fontSize: 10, marginTop: 7 }, addButton: { minHeight: 42, borderRadius: 11, backgroundColor: '#0f766e', alignItems: 'center', justifyContent: 'center', marginTop: 12 }, addButtonText: { color: '#fff', fontSize: 12, fontWeight: '800' }, disabled: { opacity: 0.5 },
  courseHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20, marginBottom: 2 }, courseTitle: { color: '#1a3029', fontSize: 16, fontWeight: '800' }, empty: { padding: 15, backgroundColor: '#fff', borderRadius: 15, borderWidth: 1, borderColor: '#e7ece9', marginTop: 8 }, emptyTitle: { color: '#30443c', fontWeight: '800', fontSize: 12 }, emptyText: { color: '#89968f', fontSize: 10, marginTop: 4 }, courseCard: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 8, padding: 10, borderRadius: 15, borderWidth: 1, borderColor: '#e7ece9', backgroundColor: '#fff' }, courseAvatar: { width: 35, height: 35, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#eaf3ef' }, courseAvatarText: { color: '#28785f', fontSize: 14, fontWeight: '800' }, courseCopy: { flex: 1 }, courseName: { color: '#263a31', fontSize: 11, fontWeight: '800' }, courseMeta: { color: '#96a29c', fontSize: 9, marginTop: 3 }, courseGrade: { minWidth: 34, height: 29, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: '#eff5f2' }, courseGradeText: { color: '#467260', fontSize: 10, fontWeight: '800' }, removeButton: { width: 24, height: 29, alignItems: 'center', justifyContent: 'center' }, removeText: { color: '#a9b2ae', fontSize: 20 }, note: { color: '#99a49e', textAlign: 'center', fontSize: 9, marginTop: 12 },
});
