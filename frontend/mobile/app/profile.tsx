import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiFetch } from '@/lib/api';
import { type AppLanguage, useAuth } from '@/lib/auth';
import { LANGUAGE_OPTIONS, useI18n } from '@/lib/i18n';
import { ensureReminderPermission } from '@/lib/reminders';

type PermissionKey = 'microphone' | 'camera' | 'notifications';
type PermissionItem = { key: PermissionKey; label: string; detail: string; granted: boolean; canAskAgain: boolean };

export default function Profile() {
  const router = useRouter();
  const { user, updateUser, signOut } = useAuth();
  const { language, setLanguage, t } = useI18n();
  const [name, setName] = useState(user?.full_name || '');
  const [course, setCourse] = useState(user?.course_of_study || '');
  const [country, setCountry] = useState<'US' | 'IN'>(user?.country || 'US');
  const [occupation, setOccupation] = useState(user?.occupation || 'Student');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState('');
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [signingOut, setSigningOut] = useState(false);

  const notify = (text: string) => {
    setMessage(text);
    setTimeout(() => setMessage(''), 2500);
  };

  const refreshPermissions = useCallback(async () => {
    const [mic, camera, notifications] = await Promise.all([
      getRecordingPermissionsAsync().catch(() => ({ granted: false, canAskAgain: true })),
      ImagePicker.getCameraPermissionsAsync().catch(() => ({ granted: false, canAskAgain: true })),
      Notifications.getPermissionsAsync().catch(() => ({ granted: false, canAskAgain: true })),
    ]);
    setPermissions([
      {
        key: 'microphone',
        label: t('profile.permMic'),
        detail: t('profile.permMicDetail'),
        granted: !!mic.granted,
        canAskAgain: mic.canAskAgain !== false,
      },
      {
        key: 'camera',
        label: t('profile.permCam'),
        detail: t('profile.permCamDetail'),
        granted: !!camera.granted,
        canAskAgain: camera.canAskAgain !== false,
      },
      {
        key: 'notifications',
        label: t('profile.permNotif'),
        detail: t('profile.permNotifDetail'),
        granted: !!notifications.granted,
        canAskAgain: notifications.canAskAgain !== false,
      },
    ]);
  }, [t]);

  useFocusEffect(useCallback(() => { void refreshPermissions(); }, [refreshPermissions]));

  const requestOne = async (item: PermissionItem) => {
    if (!item.canAskAgain) {
      await Linking.openSettings();
      return;
    }
    if (item.key === 'microphone') await requestRecordingPermissionsAsync();
    else if (item.key === 'camera') await ImagePicker.requestCameraPermissionsAsync();
    else await ensureReminderPermission();
    await refreshPermissions();
  };

  const requestAll = async () => {
    for (const item of permissions) {
      if (item.granted || !item.canAskAgain) continue;
      if (item.key === 'microphone') await requestRecordingPermissionsAsync();
      else if (item.key === 'camera') await ImagePicker.requestCameraPermissionsAsync();
      else await ensureReminderPermission();
    }
    await refreshPermissions();
    notify('Permissions updated');
  };

  const save = async (nextLang: AppLanguage = language) => {
    try {
      const r = await apiFetch('/api/auth/profile', { method: 'PATCH', body: JSON.stringify({ full_name: name, course_of_study: course, country, occupation, preferred_language: nextLang }) });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail);
      updateUser(d);
      notify(t('profile.profileSaved'));
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not save profile');
    }
  };

  const changeLanguage = async (nextLang: AppLanguage) => {
    await setLanguage(nextLang);
    try {
      const r = await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: user?.full_name ?? name,
          course_of_study: user?.course_of_study ?? course,
          country: user?.country ?? country,
          occupation: user?.occupation ?? occupation,
          preferred_language: nextLang,
        }),
      });
      const d = await r.json();
      if (r.ok) updateUser(d);
    } catch { /* local preference is already saved */ }
    notify(t('profile.languageSaved'));
  };

  const change = async () => {
    try {
      const r = await apiFetch('/api/auth/password', { method: 'POST', body: JSON.stringify({ current_password: current, new_password: next }) });
      const d = await r.json();
      if (!r.ok) throw Error(d.detail);
      setCurrent('');
      setNext('');
      notify('Password updated');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not change password');
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      router.replace('/signin');
    } finally {
      setSigningOut(false);
    }
  };

  const missingCount = permissions.filter((item) => !item.granted).length;

  return (
    <>
      <ScrollView style={s.page} contentContainerStyle={s.content}>
        <Pressable onPress={() => router.back()}><Text style={s.back}>{t('common.backSpace')}</Text></Pressable>
        <Text style={s.title}>{t('profile.title')}</Text>
        <Text style={s.email}>{user?.email}</Text>

        <View style={s.card}>
          <Text style={s.heading}>{t('profile.languageHeading')}</Text>
          <Text style={s.helper}>{t('profile.languageHelper')}</Text>
          <View style={s.row}>
            {LANGUAGE_OPTIONS.map((opt) => (
              <Pressable key={opt.code} accessibilityRole="button" onPress={() => void changeLanguage(opt.code)} style={[s.choice, language === opt.code && s.selected]}>
                <Text style={language === opt.code ? s.selectedText : s.choiceText}>{opt.nativeLabel}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={s.card}>
          <Text style={s.heading}>{t('profile.permissionsHeading')}</Text>
          <Text style={s.helper}>{t('profile.permissionsHelper')}</Text>
          {permissions.map((item) => (
            <View key={item.key} style={s.permRow}>
              <View style={s.permInfo}>
                <Text style={s.permLabel}>{item.label}</Text>
                <Text style={s.permDetail}>{item.detail}</Text>
              </View>
              {item.granted ? (
                <View style={s.badgeGranted}><Text style={s.badgeGrantedText}>{t('common.allowed')}</Text></View>
              ) : (
                <Pressable accessibilityRole="button" onPress={() => void requestOne(item)} style={s.permButton}>
                  <Text style={s.permButtonText}>{item.canAskAgain ? t('common.allow') : t('common.settings')}</Text>
                </Pressable>
              )}
            </View>
          ))}
          {missingCount > 0 && (
            <Pressable accessibilityRole="button" style={s.button} onPress={() => void requestAll()}>
              <Text style={s.buttonText}>{t('profile.allowMissing')} ({missingCount})</Text>
            </Pressable>
          )}
        </View>

        <View style={s.card}>
          <Text style={s.heading}>{t('profile.detailsHeading')}</Text>
          <TextInput style={s.input} placeholder={t('auth.name')} value={name} onChangeText={setName} />
          <TextInput style={s.input} placeholder={t('auth.course')} value={course} onChangeText={setCourse} />
          <Text style={s.label}>{t('profile.gpaLabel')}</Text>
          <View style={s.row}>
            {(['US', 'IN'] as const).map((c) => (
              <Pressable key={c} onPress={() => setCountry(c)} style={[s.choice, country === c && s.selected]}>
                <Text style={country === c ? s.selectedText : s.choiceText}>{c === 'US' ? 'USA · 4.0' : 'India · 10.0'}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput style={s.input} placeholder={t('auth.occupation')} value={occupation} onChangeText={setOccupation} />
          <Pressable style={s.button} onPress={() => void save()}><Text style={s.buttonText}>{t('profile.saveProfile')}</Text></Pressable>
        </View>

        <View style={s.card}>
          <Text style={s.heading}>{t('profile.passwordHeading')}</Text>
          <TextInput style={s.input} placeholder={t('profile.currentPassword')} secureTextEntry value={current} onChangeText={setCurrent} />
          <TextInput style={s.input} placeholder={t('profile.newPassword')} secureTextEntry value={next} onChangeText={setNext} />
          <Pressable style={[s.button, (!current || next.length < 8) && s.disabled]} disabled={!current || next.length < 8} onPress={() => void change()}>
            <Text style={s.buttonText}>{t('profile.updatePassword')}</Text>
          </Pressable>
        </View>

        <Pressable accessibilityRole="button" accessibilityLabel={t('common.signOut')} disabled={signingOut} style={[s.signOutButton, signingOut && s.disabled]} onPress={() => void handleSignOut()}>
          <Text style={s.signOutText}>{signingOut ? t('common.signingOut') : t('common.signOut')}</Text>
        </Pressable>
      </ScrollView>

      <Modal transparent visible={!!message} animationType="fade" onRequestClose={() => setMessage('')}>
        <View style={s.modal}><View style={s.popup}><Text style={s.popupText}>{message}</Text></View></View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fb' },
  content: { padding: 20, paddingBottom: 44 },
  back: { color: '#0f766e', fontWeight: '800', fontSize: 10 },
  title: { fontSize: 26, fontWeight: '800', color: '#18332a', marginTop: 20 },
  email: { color: '#71827a', marginTop: 4, marginBottom: 16 },
  card: { backgroundColor: '#fff', borderRadius: 18, padding: 16, marginTop: 12, gap: 11, borderWidth: 1, borderColor: '#e6ecef' },
  heading: { fontSize: 16, fontWeight: '800', color: '#18332a' },
  helper: { fontSize: 11, lineHeight: 16, color: '#64748b' },
  permRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  permInfo: { flex: 1 },
  permLabel: { fontSize: 13, fontWeight: '700', color: '#18332a' },
  permDetail: { fontSize: 10, color: '#64748b', marginTop: 1 },
  badgeGranted: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: '#dff2ec' },
  badgeGrantedText: { fontSize: 11, fontWeight: '800', color: '#0f766e' },
  permButton: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: '#fef3c7', borderWidth: 1, borderColor: '#fde68a' },
  permButtonText: { fontSize: 11, fontWeight: '800', color: '#92400e' },
  input: { borderWidth: 1, borderColor: '#dce5e0', borderRadius: 11, padding: 12, color: '#18332a' },
  label: { fontSize: 9, fontWeight: '800', letterSpacing: 1, color: '#71827a' },
  row: { flexDirection: 'row', gap: 8 },
  choice: { flex: 1, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#dce5e0', alignItems: 'center' },
  selected: { backgroundColor: '#0f766e', borderColor: '#0f766e' },
  choiceText: { color: '#486057' },
  selectedText: { color: '#fff', fontWeight: '700' },
  button: { backgroundColor: '#0f766e', padding: 13, borderRadius: 11, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '800' },
  disabled: { opacity: 0.45 },
  signOutButton: { marginTop: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: '#f1c7c7', padding: 14, borderRadius: 14, alignItems: 'center' },
  signOutText: { color: '#b91c1c', fontWeight: '800', fontSize: 14 },
  modal: { flex: 1, backgroundColor: 'rgba(15,23,42,0.22)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  popup: { backgroundColor: '#fff', paddingVertical: 16, paddingHorizontal: 22, borderRadius: 16, elevation: 10, shadowColor: '#0f172a', shadowOpacity: 0.16, shadowRadius: 14 },
  popupText: { color: '#0f766e', fontWeight: '800', fontSize: 15 },
});
