import { useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';

export default function SignUp() {
  const { signUp } = useAuth();
  const { language, t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [fullName, setFullName] = useState(''); const [course, setCourse] = useState(''); const [occupation, setOccupation] = useState('Student'); const [country, setCountry] = useState<'US'|'IN'>('US'); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async () => { setBusy(true); setError(''); try { await signUp(email.trim(), password, { full_name: fullName, course_of_study: course, occupation, country, preferred_language: language }); router.replace('/home'); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Please try again.'); } finally { setBusy(false); } };
  return <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><View style={styles.card}>
    <View style={styles.brand}><Text style={styles.cap}>✦</Text><Text style={styles.brandText}>{t('app.name')}</Text></View>
    <Text style={styles.title}>{t('auth.createTitle')}</Text><Text style={styles.subtitle}>{t('auth.createSub')}</Text>
    <Text style={styles.label}>{t('auth.name')}</Text><TextInput style={styles.input} value={fullName} onChangeText={setFullName} />
    <Text style={styles.label}>{t('auth.course')}</Text><TextInput style={styles.input} value={course} onChangeText={setCourse} placeholder="e.g. Computer Science" />
    <Text style={styles.label}>{t('auth.countryScale')}</Text><View style={{flexDirection:'row',gap:8}}>{(['US','IN'] as const).map(c=><Pressable key={c} onPress={()=>setCountry(c)} style={[styles.input,{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:country===c?'#e8f5f0':'#fff'}]}><Text>{c==='US'?'USA · 4.0':'India · 10.0'}</Text></Pressable>)}</View>
    <Text style={styles.label}>{t('auth.occupation')}</Text><TextInput style={styles.input} value={occupation} onChangeText={setOccupation} />
    <Text style={styles.label}>{t('auth.email')}</Text><TextInput style={styles.input} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="you@example.com" value={email} onChangeText={setEmail} />
    <Text style={styles.label}>{t('auth.password')}</Text><TextInput style={styles.input} secureTextEntry autoComplete="new-password" placeholder={t('auth.passwordHint')} value={password} onChangeText={setPassword} />
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Pressable accessibilityRole="button" onPress={() => void submit()} disabled={busy || password.length < 8 || !email} style={[styles.button, (password.length < 8 || !email) && styles.disabled]}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{t('auth.createAccount')}</Text>}</Pressable>
    <Text style={styles.footer}>{t('auth.alreadyHave')} <Link href="/signin" style={styles.link}>{t('auth.signIn')}</Link></Text>
  </View></KeyboardAvoidingView>;
}

const styles = StyleSheet.create({ page: { flex: 1, justifyContent: 'center', padding: 22, backgroundColor: '#f5f7fb' }, card: { width: '100%', maxWidth: 440, alignSelf: 'center', backgroundColor: '#fff', padding: 26, borderRadius: 26 }, brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 }, cap: { color: '#0f766e', fontSize: 28 }, brandText: { color: '#10231f', fontSize: 20, fontWeight: '800' }, title: { marginTop: 28, color: '#10231f', fontSize: 27, fontWeight: '800', textAlign: 'center' }, subtitle: { marginTop: 7, marginBottom: 24, color: '#64748b', textAlign: 'center' }, label: { color: '#334155', fontSize: 13, fontWeight: '700', marginBottom: 7, marginTop: 13 }, input: { minHeight: 50, borderWidth: 1, borderColor: '#dce4e8', borderRadius: 13, paddingHorizontal: 14, color: '#10231f', fontSize: 16 }, button: { marginTop: 22, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#0f766e' }, buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' }, disabled: { opacity: 0.5 }, footer: { marginTop: 20, textAlign: 'center', color: '#64748b' }, link: { color: '#0f766e', fontWeight: '700' }, error: { color: '#b91c1c', marginTop: 12 } });
