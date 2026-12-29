import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { AuthProvider, useAuth } from '@/lib/auth';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function SplashGate({ children }: { children: React.ReactNode }) {
  const { loading } = useAuth();
  useEffect(() => {
    if (!loading) void SplashScreen.hideAsync().catch(() => undefined);
  }, [loading]);
  return <>{children}</>;
}

export default function RootLayout() {
  return <AuthProvider><SplashGate><StatusBar style="dark" /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#f5f7fb' } }}><Stack.Screen name="practice" options={{ title: 'Practice & focus' }} /></Stack></SplashGate></AuthProvider>;
}
