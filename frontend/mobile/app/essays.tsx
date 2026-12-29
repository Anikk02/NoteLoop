import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

const ESSAY_RUBRIC = [
  { name: 'Thesis & task response', maxScore: 25 },
  { name: 'Organization & coherence', maxScore: 20 },
  { name: 'Evidence & development', maxScore: 25 },
  { name: 'Language & vocabulary', maxScore: 15 },
  { name: 'Grammar & mechanics', maxScore: 15 },
];
const EMAIL_RUBRIC = [
  { name: 'Subject & Purpose', maxScore: 20 },
  { name: 'Clarity & Structure', maxScore: 25 },
  { name: 'Tone & Professionalism', maxScore: 20 },
  { name: 'Action & Next Steps', maxScore: 20 },
  { name: 'Grammar & Conciseness', maxScore: 15 },
];
type Score = { name: string; score: number; maxScore: number; comment: string };
type Evaluation = { id: string; kind?: 'essay' | 'email'; essay_title: string; rubric_name: string; overall_score: number; word_count: number; scores: Score[]; strengths: string[]; improvements: string[]; feedback: string; created_at: string };

export default function Essays() {
  const router = useRouter();
  const { t } = useI18n();
  const [kind, setKind] = useState<'essay' | 'email'>('essay');
  const [essayTitle, setEssayTitle] = useState('');
  const [essayText, setEssayText] = useState('');
  const [result, setResult] = useState<Evaluation | null>(null);
  const [history, setHistory] = useState<Evaluation[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [savingChecklist, setSavingChecklist] = useState(false);
  const [checklistSaved, setChecklistSaved] = useState(false);
  const wordCount = useMemo(() => essayText.trim() ? essayText.trim().split(/\s+/).length : 0, [essayText]);

  const loadHistory = useCallback(async () => {
    try { setHistory(await (await apiFetch('/api/essay_evaluations?order_by=created_at%3Adesc&limit=6')).json()); }
    catch { /* grading can still be used when history cannot load */ }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadHistory(); }, [loadHistory]);

  const activeRubric = kind === 'email' ? EMAIL_RUBRIC : ESSAY_RUBRIC;
  const activeRubricName = kind === 'email' ? 'Professional Email · 100 points' : 'Standard Academic · 100 points';

  const grade = async () => {
    if (!essayText.trim() || busy) return;
    setBusy(true); setError(''); setResult(null);
    try {
      const response = await apiFetch('/api/essays/grade', { method: 'POST', body: JSON.stringify({ kind, essay_title: essayTitle.trim() || (kind === 'email' ? 'Untitled email' : 'Untitled essay'), essay_text: essayText, rubric_name: activeRubricName, criteria: activeRubric }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.detail || 'Essay grading failed.');
      setResult(payload as Evaluation);
      await loadHistory();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Essay grading failed. Please try again.'); }
    finally { setBusy(false); }
  };
  const saveChecklist = async () => {
    if (!result || savingChecklist) return;
    setSavingChecklist(true); setError('');
    try {
      const response = await apiFetch('/api/notes', { method: 'POST', body: JSON.stringify({ title: `${result.essay_title} — writing checklist`, subject: 'Essay feedback', content: result.improvements.map((item, index) => `${index + 1}. ${item}`).join('\n') || result.feedback, pinned: false }) });
      if (!response.ok) { const payload = await response.json(); throw new Error(payload.detail || 'Could not save writing checklist.'); }
      setChecklistSaved(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save writing checklist.'); }
    finally { setSavingChecklist(false); }
  };

  return <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" onPress={() => router.canGoBack() ? router.back() : router.replace('/home')} style={styles.back}><Text style={styles.backArrow}>‹</Text><Text style={styles.backText}>{t('app.space')}</Text></Pressable>
    <View style={styles.titleRow}><View style={styles.titleIcon}><Text style={styles.titleIconText}>✎</Text></View><View style={{ flex: 1 }}><Text style={styles.title}>{t('essays.title')}</Text><Text style={styles.subtitle}>{t('essays.subtitle')}</Text></View></View>
    <View style={styles.modeTabs}>{(['essay', 'email'] as const).map((item) => <Pressable key={item} accessibilityRole="button" onPress={() => { setKind(item); setResult(null); setError(''); }} style={[styles.modeTab, kind === item && styles.modeTabActive]}><Text style={[styles.modeTabText, kind === item && styles.modeTabTextActive]}>{item === 'essay' ? t('essays.modeEssay') : t('essays.modeEmail')}</Text></Pressable>)}</View>
    <View style={styles.rubricCard}><View style={styles.rubricHeader}><View><Text style={styles.rubricEyebrow}>{kind === 'email' ? t('essays.rubricEmail') : t('essays.rubricEssay')}</Text><Text style={styles.rubricTotal}>{t('essays.pointsTotal')}</Text></View><View style={styles.rubricBadge}><Text style={styles.rubricBadgeText}>100</Text></View></View><View style={styles.criteriaWrap}>{activeRubric.map((item) => <View key={item.name} style={styles.criterionPill}><Text style={styles.criterionName}>{item.name}</Text><Text style={styles.criterionPoints}>{item.maxScore}</Text></View>)}</View></View>

    <View style={styles.form}>
      <Text style={styles.label}>{kind === 'email' ? t('essays.titleLabelEmail') : t('essays.titleLabelEssay')} <Text style={styles.optional}>{t('essays.optional')}</Text></Text>
      <TextInput value={essayTitle} onChangeText={setEssayTitle} placeholder={kind === 'email' ? 'e.g. Request for research internship' : 'e.g. The role of renewable energy'} placeholderTextColor="#9aa7a1" style={styles.titleInput} />
      <View style={styles.labelRow}><Text style={styles.label}>{kind === 'email' ? t('essays.textLabelEmail') : t('essays.textLabelEssay')}</Text><Text style={styles.wordCount}>{wordCount} {t('essays.words')}</Text></View>
      <TextInput value={essayText} onChangeText={setEssayText} placeholder={kind === 'email' ? t('essays.placeholderEmail') : t('essays.placeholderEssay')} placeholderTextColor="#9aa7a1" multiline textAlignVertical="top" style={styles.essayInput} />
      {!!error && <Text style={styles.error}>{error}</Text>}
      <Pressable accessibilityRole="button" disabled={!essayText.trim() || busy} onPress={() => void grade()} style={({ pressed }) => [styles.gradeButton, (!essayText.trim() || busy) && styles.disabled, pressed && styles.pressed]}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.gradeButtonText}>{kind === 'email' ? t('essays.gradeEmail') : t('essays.gradeEssay')}</Text>}</Pressable>
      <Text style={styles.formHint}>The grader uses the rubric above and gives criterion-by-criterion feedback.</Text>
    </View>

    {result && <View style={styles.resultCard}>
      <Text style={styles.resultEyebrow}>{t('essays.result')}</Text>
      <View style={styles.scoreRow}><View style={styles.scoreBadge}><Text style={styles.scoreNumber}>{result.overall_score}</Text><Text style={styles.scoreOutOf}>/ 100</Text></View><View style={styles.scoreInfo}><Text style={styles.resultTitle}>{result.essay_title}</Text><Text style={styles.resultFeedback}>{result.feedback}</Text></View></View>
      <View style={styles.divider} />
      {result.scores.map((score) => <View key={score.name} style={styles.scoreItem}><View style={styles.scoreItemTop}><Text style={styles.scoreName}>{score.name}</Text><Text style={styles.scoreValue}>{score.score} / {score.maxScore}</Text></View><View style={styles.track}><View style={[styles.fill, { width: `${score.maxScore ? (score.score / score.maxScore) * 100 : 0}%` }]} /></View><Text style={styles.scoreComment}>{score.comment}</Text></View>)}
      {!!result.strengths.length && <View style={styles.feedbackSection}><Text style={styles.strengthTitle}>{t('essays.working')}</Text>{result.strengths.map((item, index) => <Text key={index} style={styles.strengthText}>• {item}</Text>)}</View>}
      {!!result.improvements.length && <View style={[styles.feedbackSection, styles.improveBox]}><Text style={styles.improveTitle}>{t('essays.improve')}</Text>{result.improvements.map((item, index) => <Text key={index} style={styles.improveText}>• {item}</Text>)}</View>}
      <Pressable accessibilityRole="button" disabled={savingChecklist || checklistSaved} onPress={() => void saveChecklist()} style={[styles.saveChecklist, (savingChecklist || checklistSaved) && styles.disabled]}><Text style={styles.saveChecklistText}>{checklistSaved ? t('essays.savedChecklist') : savingChecklist ? t('common.saving') : t('essays.saveChecklist')}</Text></Pressable>
    </View>}

    <View style={styles.historyHeader}><Text style={styles.historyTitle}>{t('essays.recent')}</Text>{loading && <ActivityIndicator size="small" color="#0f766e" />}</View>
    {!loading && history.length === 0 && <Text style={styles.empty}>Your graded essays and emails will be saved here.</Text>}
    {history.map((item) => <View key={item.id} style={styles.historyCard}><View style={styles.historyCopy}><Text numberOfLines={1} style={styles.historyEssayTitle}>{item.essay_title}</Text><Text style={styles.historyMeta}>{item.kind === 'email' ? `${t('essays.modeEmail')} · ` : `${t('essays.modeEssay')} · `}{item.word_count} {t('essays.words')} · {item.rubric_name}</Text></View><View style={styles.historyScore}><Text style={styles.historyScoreText}>{Number(item.overall_score)}</Text></View></View>)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb' }, content: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 42 }, back: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7 }, backArrow: { color: '#0f766e', fontSize: 26, lineHeight: 29 }, backText: { color: '#71827a', fontWeight: '800', fontSize: 9, letterSpacing: 1.3 }, titleRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 19 }, titleIcon: { width: 49, height: 49, borderRadius: 16, backgroundColor: '#fff0d8', alignItems: 'center', justifyContent: 'center' }, titleIconText: { color: '#ac6b0d', fontSize: 25, fontWeight: '800' }, title: { color: '#132c24', fontSize: 23, fontWeight: '800' }, subtitle: { color: '#7c8984', fontSize: 12, marginTop: 3 },
  rubricCard: { backgroundColor: '#172e26', borderRadius: 19, padding: 15, marginTop: 12 }, rubricHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modeTabs: { flexDirection: 'row', gap: 6, marginTop: 16, padding: 4, borderRadius: 13, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5ece8' }, modeTab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 10 }, modeTabActive: { backgroundColor: '#0f766e' }, modeTabText: { color: '#64748b', fontSize: 12, fontWeight: '800' }, modeTabTextActive: { color: '#fff' }, rubricEyebrow: { color: '#9fd4bf', fontSize: 8, letterSpacing: 1.5, fontWeight: '800' }, rubricTotal: { color: '#fff', fontSize: 17, fontWeight: '800', marginTop: 4 }, rubricBadge: { width: 42, height: 42, borderRadius: 14, backgroundColor: '#285446', alignItems: 'center', justifyContent: 'center' }, rubricBadgeText: { color: '#c7f5e2', fontWeight: '800', fontSize: 15 }, criteriaWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }, criterionPill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, backgroundColor: '#24443a', paddingHorizontal: 8, paddingVertical: 6 }, criterionName: { color: '#e1f1e9', fontSize: 9, fontWeight: '600' }, criterionPoints: { color: '#a8e2cc', fontSize: 9, fontWeight: '800' },
  form: { marginTop: 13, backgroundColor: '#fff', borderRadius: 20, borderColor: '#e7ece9', borderWidth: 1, padding: 15 }, label: { color: '#41544b', fontSize: 11, fontWeight: '800' }, optional: { color: '#9aa7a1', fontWeight: '500' }, titleInput: { minHeight: 43, borderWidth: 1, borderColor: '#e1e8e4', borderRadius: 12, paddingHorizontal: 11, color: '#162d25', fontSize: 13, marginTop: 7 }, labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 13 }, wordCount: { color: '#95a19c', fontSize: 10 }, essayInput: { minHeight: 180, maxHeight: 360, borderWidth: 1, borderColor: '#e1e8e4', borderRadius: 12, paddingHorizontal: 11, paddingTop: 11, color: '#162d25', fontSize: 13, lineHeight: 20, marginTop: 7 }, gradeButton: { minHeight: 48, borderRadius: 13, backgroundColor: '#d39124', alignItems: 'center', justifyContent: 'center', marginTop: 12 }, gradeButtonText: { color: '#fff', fontSize: 14, fontWeight: '800' }, disabled: { opacity: 0.48 }, pressed: { opacity: 0.8 }, formHint: { textAlign: 'center', color: '#98a49e', fontSize: 9, lineHeight: 14, marginTop: 8 }, error: { color: '#b91c1c', fontSize: 11, marginTop: 8 },
  resultCard: { marginTop: 14, padding: 15, backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: '#e7ece9' }, resultEyebrow: { color: '#0f766e', letterSpacing: 1.4, fontWeight: '800', fontSize: 9 }, scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 }, scoreBadge: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: '#e5f5ee' }, scoreNumber: { color: '#0c765b', fontSize: 25, fontWeight: '800', lineHeight: 28 }, scoreOutOf: { color: '#6b8c7f', fontSize: 9, fontWeight: '700' }, scoreInfo: { flex: 1 }, resultTitle: { color: '#1a3029', fontSize: 13, fontWeight: '800' }, resultFeedback: { color: '#788680', fontSize: 10, lineHeight: 15, marginTop: 4 }, divider: { height: 1, backgroundColor: '#edf0ef', marginVertical: 13 }, scoreItem: { marginBottom: 11 }, scoreItemTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, scoreName: { color: '#30443c', fontSize: 11, fontWeight: '700' }, scoreValue: { color: '#62756c', fontSize: 10, fontWeight: '700' }, track: { height: 5, borderRadius: 5, backgroundColor: '#edf1ef', marginTop: 5, overflow: 'hidden' }, fill: { height: '100%', borderRadius: 5, backgroundColor: '#19a77e' }, scoreComment: { color: '#7e8b85', fontSize: 10, lineHeight: 15, marginTop: 4 }, feedbackSection: { backgroundColor: '#eff8f4', borderRadius: 13, padding: 11, marginTop: 5 }, strengthTitle: { color: '#207452', fontSize: 11, fontWeight: '800' }, strengthText: { color: '#4a6d5a', fontSize: 10, lineHeight: 15, marginTop: 4 }, improveBox: { backgroundColor: '#fff7e9' }, improveTitle: { color: '#9a6518', fontSize: 11, fontWeight: '800' }, improveText: { color: '#806338', fontSize: 10, lineHeight: 15, marginTop: 4 }, saveChecklist: { minHeight: 42, alignItems: 'center', justifyContent: 'center', marginTop: 12, borderRadius: 11, backgroundColor: '#e8f6ef' }, saveChecklistText: { color: '#137657', fontSize: 10, fontWeight: '800' },
  historyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 21, marginBottom: 8 }, historyTitle: { color: '#1a3029', fontSize: 16, fontWeight: '800' }, empty: { color: '#91a099', fontSize: 11, textAlign: 'center', paddingVertical: 17 }, historyCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 15, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e7ece9', marginTop: 7 }, historyCopy: { flex: 1 }, historyEssayTitle: { color: '#243930', fontSize: 12, fontWeight: '700' }, historyMeta: { color: '#97a29d', fontSize: 9, marginTop: 3 }, historyScore: { minWidth: 41, height: 35, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#e5f5ee' }, historyScoreText: { color: '#0c765b', fontSize: 13, fontWeight: '800' },
});
