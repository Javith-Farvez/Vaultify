import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAppStore } from '../src/store/useAppStore';
import { useMobileSecurityLifecycle } from '../src/hooks/useMobileSecurityLifecycle';
import { getPalette } from '../src/constants/theme';

export default function RootLayout() {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const status = useAppStore((s) => s.status);
  const theme = useAppStore((s) => s.settings.theme);
  const router = useRouter();
  const segments = useSegments() as string[];

  useMobileSecurityLifecycle();

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (status === 'booting') return;

    const rootSeg = segments[0];
    const inAuthGroup = rootSeg === '(auth)';
    const inPublicWelcome = rootSeg === 'welcome' || !rootSeg;

    if (status === 'logged_out') {
      if (!inPublicWelcome && !(inAuthGroup && (segments[1] === 'login' || segments[1] === 'register'))) {
        router.replace('/welcome');
      }
      return;
    }

    if (status === 'requires_2fa') {
      if (!(inAuthGroup && segments[1] === 'two-factor')) {
        router.replace('/(auth)/two-factor');
      }
      return;
    }

    if (status === 'locked') {
      if (!(inAuthGroup && segments[1] === 'unlock')) {
        router.replace('/(auth)/unlock');
      }
      return;
    }

    if (status === 'unlocked' && (inAuthGroup || inPublicWelcome)) {
      router.replace('/(tabs)/dashboard');
    }
  }, [status, segments, router]);

  const palette = getPalette(theme);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: palette.background },
            animation: 'fade',
          }}
        />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

