import { FormEvent, useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';

export default function SignIn() {
  const { signIn } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); setError(''); try { await signIn(email.trim(), password); router.replace('/home'); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Please try again.'); } finally { setBusy(false); } };
  return <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={styles.card}>
    <View style={styles.brand}><Text style={styles.cap}>✦</Text><Text style={styles.brandText}>{t('app.name')}</Text></View>
    <Text style={styles.title}>{t('auth.welcomeBack')}</Text><Text style={styles.subtitle}>{t('auth.signInSub')}</Text>
    <Text style={styles.label}>{t('auth.email')}</Text><TextInput style={styles.input} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="you@example.com" value={email} onChangeText={setEmail} />
    <Text style={styles.label}>{t('auth.password')}</Text><TextInput style={styles.input} secureTextEntry autoComplete="current-password" placeholder={t('auth.passwordHint')} value={password} onChangeText={setPassword} />
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Pressable accessibilityRole="button" onPress={() => void submit()} disabled={busy} style={styles.button}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{t('auth.signIn')}</Text>}</Pressable>
    <Text style={styles.footer}>{t('auth.newTo')} <Link href="/signup" style={styles.link}>{t('auth.createAccount')}</Link></Text>
  </View></KeyboardAvoidingView>;
}

const styles = StyleSheet.create({ page: { flex: 1, justifyContent: 'center', padding: 22, backgroundColor: '#f5f7fb' }, card: { width: '100%', maxWidth: 440, alignSelf: 'center', backgroundColor: '#fff', padding: 26, borderRadius: 26 }, brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 }, cap: { color: '#0f766e', fontSize: 28 }, brandText: { color: '#10231f', fontSize: 20, fontWeight: '800' }, title: { marginTop: 28, color: '#10231f', fontSize: 27, fontWeight: '800', textAlign: 'center' }, subtitle: { marginTop: 7, marginBottom: 24, color: '#64748b', textAlign: 'center' }, label: { color: '#334155', fontSize: 13, fontWeight: '700', marginBottom: 7, marginTop: 13 }, input: { minHeight: 50, borderWidth: 1, borderColor: '#dce4e8', borderRadius: 13, paddingHorizontal: 14, color: '#10231f', fontSize: 16 }, button: { marginTop: 22, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#0f766e' }, buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' }, footer: { marginTop: 20, textAlign: 'center', color: '#64748b' }, link: { color: '#0f766e', fontWeight: '700' }, error: { color: '#b91c1c', marginTop: 12 } });
