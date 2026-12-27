import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/lib/auth';

export default function RootLayout() {
  return <AuthProvider><StatusBar style="dark" /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#f5f7fb' } }}><Stack.Screen name="practice" options={{ title: 'Practice & focus' }} /></Stack></AuthProvider>;
}
