import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { getRecordingPermissionsAsync } from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { apiFetch } from '@/lib/api';
import { type TranslationKey, useI18n } from '@/lib/i18n';

const TOOLS: { nameKey: TranslationKey; detailKey: TranslationKey; icon: string; route: '/study-chat' | '/planner' | '/notes' | '/timetable' | '/essays' | '/gpa' | '/practice' | '/audio-recap' | '/syllabus' | '/snap-solve'; tone: string }[] = [
  { nameKey: 'tool.studyChat', detailKey: 'tool.studyChatDesc', icon: '✦', route: '/study-chat', tone: '#dff2ec' },
  { nameKey: 'tool.planner', detailKey: 'tool.plannerDesc', icon: '✓', route: '/planner', tone: '#e7edff' },
  { nameKey: 'tool.notes', detailKey: 'tool.notesDesc', icon: '▤', route: '/notes', tone: '#fff1dd' },
  { nameKey: 'tool.timetable', detailKey: 'tool.timetableDesc', icon: '◷', route: '/timetable', tone: '#eee8ff' },
  { nameKey: 'tool.essays', detailKey: 'tool.essaysDesc', icon: '✎', route: '/essays', tone: '#fff0d8' },
  { nameKey: 'tool.gpa', detailKey: 'tool.gpaDesc', icon: '∑', route: '/gpa', tone: '#e2efff' },
  { nameKey: 'tool.practice', detailKey: 'tool.practiceDesc', icon: '◉', route: '/practice', tone: '#e7f5ed' },
  { nameKey: 'tool.audioRecap', detailKey: 'tool.audioRecapDesc', icon: '♪', route: '/audio-recap', tone: '#e0f2fe' },
  { nameKey: 'tool.syllabus', detailKey: 'tool.syllabusDesc', icon: '☍', route: '/syllabus', tone: '#f3e8ff' },
  { nameKey: 'tool.snapSolve', detailKey: 'tool.snapSolveDesc', icon: '▧', route: '/snap-solve', tone: '#dcfce7' },
];

export default function Home() {
  const { user, loading, signOut } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [documentCount, setDocumentCount] = useState<number | null>(null);
  const [openTasks, setOpenTasks] = useState<number | null>(null);
  const [recentDocument, setRecentDocument] = useState<{ id: string; title: string } | null>(null);
  const [summaryError, setSummaryError] = useState('');
  const [missingPermissions, setMissingPermissions] = useState(0);

  useEffect(() => { if (!loading && !user) router.replace('/signin'); }, [loading, user, router]);
  const loadSummary = useCallback(async () => {
    try {
      const [documentsResponse, tasksResponse] = await Promise.all([
        apiFetch('/api/documents?include_count=true&limit=1&fields=id,title&order_by=created_at%3Adesc'),
        apiFetch('/api/tasks?fields=id,done'),
      ]);
      const documentsPayload = await documentsResponse.json();
      const documents = Array.isArray(documentsPayload) ? documentsPayload : documentsPayload.rows ?? [];
      const tasks = await tasksResponse.json();
      setDocumentCount(documentsPayload.count ?? documents.length);
      setOpenTasks(tasks.filter((task: { done: boolean }) => !task.done).length);
      if (documents[0]) setRecentDocument({ id: documents[0].id, title: documents[0].title });
      else setRecentDocument(null);
      setSummaryError('');
    } catch (reason) { setDocumentCount(null); setOpenTasks(null); setSummaryError(reason instanceof Error ? reason.message : 'Could not refresh study totals.'); }
  }, []);
  useFocusEffect(useCallback(() => {
    if (!user) return;
    void loadSummary();
    void Promise.all([
      getRecordingPermissionsAsync().catch(() => ({ granted: false })),
      ImagePicker.getCameraPermissionsAsync().catch(() => ({ granted: false })),
      Notifications.getPermissionsAsync().catch(() => ({ granted: false })),
    ]).then(([mic, camera, notifications]) => {
      setMissingPermissions([mic.granted, camera.granted, notifications.granted].filter((granted) => !granted).length);
    });
  }, [loadSummary, user]));

  if (loading || !user) return <View style={styles.center}><ActivityIndicator color="#0f766e" /></View>;
  return <SafeAreaView edges={['top']} style={styles.safe}>
    <ScrollView style={styles.page} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View style={styles.brandRow}><View style={styles.brandMark}><Text style={styles.brandMarkText}>✦</Text></View><View><Text style={styles.brand}>{t('app.name')}</Text><Text style={styles.eyebrow}>{t('app.space')}</Text></View></View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('profile.title')} onPress={() => router.push('/profile')} style={({ pressed }) => [styles.profile, pressed && styles.pressed]}><Text style={styles.profileText}>{user.email.charAt(0).toUpperCase()}</Text></Pressable>
      </View>

      <View style={styles.hero}>
        <View style={styles.heroTop}><Text style={styles.kicker}>{t('home.kicker')}</Text><View style={styles.heroSpark}><Text style={styles.heroSparkText}>✦</Text></View></View>
        <Text style={styles.heroTitle}>{t('home.heroTitle')}</Text>
        <Text style={styles.heroBody}>{t('home.heroBody')}</Text>
        <View style={styles.stats}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/study-chat')} style={styles.stat}><Text style={styles.statValue}>{documentCount ?? '—'}</Text><Text style={styles.statLabel}>{t('home.studyFiles')}</Text></Pressable>
          <View style={styles.statDivider} />
          <Pressable accessibilityRole="button" onPress={() => router.push('/planner')} style={styles.stat}><Text style={styles.statValue}>{openTasks ?? '—'}</Text><Text style={styles.statLabel}>{t('home.openTasks')}</Text></Pressable>
        </View>
      </View>
      {!!summaryError && <Text accessibilityRole="alert" style={{ color: '#a83e3e', fontSize: 10, lineHeight: 15, marginTop: 8 }}>Could not refresh study totals. Check backend connectivity. ({summaryError})</Text>}

      {recentDocument && <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: recentDocument.id } })} style={({ pressed }) => [styles.continueCard, pressed && styles.pressed]}>
        <View style={styles.continueIcon}><Text style={styles.continueIconText}>↗</Text></View><View style={styles.continueText}><Text style={styles.continueEyebrow}>{t('home.continue')}</Text><Text numberOfLines={1} style={styles.continueTitle}>{recentDocument.title}</Text></View><Text style={styles.continueArrow}>›</Text>
      </Pressable>}

      {missingPermissions > 0 && <Pressable accessibilityRole="button" onPress={() => router.push('/profile')} style={({ pressed }) => [styles.permissionBanner, pressed && styles.pressed]}>
        <View style={styles.permissionText}><Text style={styles.permissionTitle}>{t('home.reviewPerms')} ({missingPermissions} {t('home.off')})</Text><Text style={styles.permissionSub}>{t('home.reviewPermsSub')}</Text></View><Text style={styles.permissionArrow}>›</Text>
      </Pressable>}

      <View style={styles.sectionHeader}><View><Text style={styles.section}>{t('home.yourTools')}</Text><Text style={styles.sectionSub}>{t('home.toolsSub')}</Text></View><Text style={styles.sectionGlyph}>✧</Text></View>
      <View style={styles.grid}>
        {TOOLS.map((tool) => <Pressable key={tool.nameKey} accessibilityRole="button" accessibilityLabel={t(tool.nameKey)} onPress={() => router.push(tool.route)} style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}>
          <View style={[styles.tileIcon, { backgroundColor: tool.tone }]}><Text style={styles.tileIconText}>{tool.icon}</Text></View><Text style={styles.tileTitle}>{t(tool.nameKey)}</Text><Text style={styles.tileDescription}>{t(tool.detailKey)}</Text><View style={styles.tileArrowWrap}><Text style={styles.tileArrow}>↗</Text></View>
        </Pressable>)}
      </View>
      <View style={styles.footer}><View style={styles.footerDot} /><Text numberOfLines={1} style={styles.account}>{t('home.signedInAs')} {user.email}</Text><Text style={styles.footerSep}>·</Text><Pressable accessibilityRole="button" onPress={() => { void signOut().then(() => router.replace('/signin')); }}><Text style={styles.signOutLink}>{t('common.signOut')}</Text></Pressable></View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f5f7fb' }, center: { flex: 1, alignItems: 'center', justifyContent: 'center' }, page: { flex: 1 }, content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 30 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 }, brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 }, brandMark: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#0f766e' }, brandMarkText: { color: '#fff', fontSize: 24 }, brand: { color: '#10231f', fontWeight: '800', fontSize: 19, letterSpacing: -0.4 }, eyebrow: { marginTop: 2, color: '#82928c', letterSpacing: 1.45, fontSize: 9, fontWeight: '800' }, profile: { width: 40, height: 40, borderRadius: 14, backgroundColor: '#e4f1ed', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#d0e7df' }, profileText: { color: '#0f766e', fontSize: 15, fontWeight: '800' },
  hero: { padding: 19, paddingBottom: 16, borderRadius: 23, backgroundColor: '#0d6e62', overflow: 'hidden' }, heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, kicker: { color: '#b8ede0', fontSize: 9, letterSpacing: 1.8, fontWeight: '800' }, heroSpark: { width: 31, height: 31, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }, heroSparkText: { color: '#d9fff2', fontSize: 19 }, heroTitle: { maxWidth: 285, marginTop: 12, color: '#fff', fontSize: 24, lineHeight: 29, fontWeight: '800', letterSpacing: -0.5 }, heroBody: { maxWidth: 260, marginTop: 5, color: '#d2f1e8', fontSize: 12, lineHeight: 18 }, stats: { flexDirection: 'row', alignItems: 'center', marginTop: 18, paddingTop: 13, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.18)' }, stat: { flex: 1 }, statValue: { color: '#fff', fontSize: 20, fontWeight: '800' }, statLabel: { color: '#b8ede0', fontSize: 8, letterSpacing: 1.3, fontWeight: '800', marginTop: 1 }, statDivider: { width: 1, height: 29, backgroundColor: 'rgba(255,255,255,0.2)', marginHorizontal: 17 },
  continueCard: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 13, padding: 12, minHeight: 66, borderRadius: 17, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5ece9' }, continueIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#e8f5f0', alignItems: 'center', justifyContent: 'center' }, continueIconText: { color: '#0f766e', fontSize: 20, fontWeight: '700' }, continueText: { flex: 1 }, continueEyebrow: { color: '#82928c', fontSize: 8, fontWeight: '800', letterSpacing: 1 }, continueTitle: { color: '#18332b', fontSize: 13, fontWeight: '700', marginTop: 3 }, continueArrow: { color: '#0f766e', fontSize: 25 },
  sectionHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 23, marginBottom: 11 }, section: { color: '#142b24', fontWeight: '800', fontSize: 18, letterSpacing: -0.3 }, sectionSub: { color: '#87938f', fontSize: 11, marginTop: 3 }, sectionGlyph: { color: '#99bcb0', fontSize: 25 }, grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 }, tile: { width: '48.5%', minHeight: 132, padding: 13, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e8ecee', shadowColor: '#17352b', shadowOpacity: 0.035, shadowOffset: { width: 0, height: 4 }, shadowRadius: 8, elevation: 1 }, tilePressed: { borderColor: '#a5d6c8', backgroundColor: '#f9fdfb', transform: [{ scale: 0.985 }] }, tileIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }, tileIconText: { color: '#126f61', fontSize: 20, fontWeight: '800' }, tileTitle: { color: '#18332b', fontSize: 14, fontWeight: '800', marginTop: 10 }, tileDescription: { color: '#82908b', fontSize: 10, lineHeight: 14, marginTop: 2, paddingRight: 7 }, tileArrowWrap: { position: 'absolute', right: 11, top: 11, width: 23, height: 23, borderRadius: 8, backgroundColor: '#f5f8f7', alignItems: 'center', justifyContent: 'center' }, tileArrow: { color: '#8ba59b', fontSize: 13, fontWeight: '800' },
  permissionBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 11, padding: 12, borderRadius: 15, backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a' }, permissionText: { flex: 1 }, permissionTitle: { color: '#92400e', fontSize: 12, fontWeight: '800' }, permissionSub: { color: '#a16207', fontSize: 10, lineHeight: 14, marginTop: 2 }, permissionArrow: { color: '#b45309', fontSize: 22 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 20 }, footerDot: { width: 6, height: 6, borderRadius: 4, backgroundColor: '#19a77e' }, account: { color: '#89958f', fontSize: 10, flexShrink: 1 }, footerSep: { color: '#cbd5e1', fontSize: 10 }, signOutLink: { color: '#b91c1c', fontSize: 10, fontWeight: '700' }, pressed: { opacity: 0.83 },
});
