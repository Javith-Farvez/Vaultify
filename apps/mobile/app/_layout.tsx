import React, { useEffect } from 'react';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAppStore } from '../src/store/useAppStore';
import { useMobileSecurityLifecycle } from '../src/hooks/useMobileSecurityLifecycle';
import { getPalette } from '../src/constants/theme';
import { resolveAuthRedirectTarget } from '../src/lib/navigation/authRedirect';

export default function RootLayout() {
  const bootstrap = useAppStore((s) => s.bootstrap);
  const status = useAppStore((s) => s.status);
  const theme = useAppStore((s) => s.settings.theme);
  const router = useRouter();
  const segments = useSegments() as string[];
  const rootNavigationState = useRootNavigationState();
  const isNavigationReady = Boolean(rootNavigationState?.key);

  useMobileSecurityLifecycle();

  useEffect(() => {
    bootstrap().catch(() => {});
  }, [bootstrap]);

  useEffect(() => {
    if (!isNavigationReady) return;
    const target = resolveAuthRedirectTarget(status, segments);
    if (target) {
      router.replace(target);
    }
  }, [isNavigationReady, status, segments, router]);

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

