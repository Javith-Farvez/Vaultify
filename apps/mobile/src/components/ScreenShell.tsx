import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSegments } from 'expo-router';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';
import { useAppStore } from '../store/useAppStore';
import { useThemePalette } from './ui';

export function ScreenShell({
  children,
  scroll = true,
  padded = true,
  includeBottomInset,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  padded?: boolean;
  includeBottomInset?: boolean;
}) {
  const palette = useThemePalette();
  const touchActivity = useAppStore((s) => s.touchActivity);
  const clipboardBanner = useAppStore((s) => s.clipboardBanner);
  const segments = useSegments() as string[];
  const inTabs = segments.includes('(tabs)');
  const applyBottom = includeBottomInset ?? !inTabs;
  const edges: Edge[] = applyBottom ? ['top', 'right', 'bottom', 'left'] : ['top', 'right', 'left'];

  return (
    <SafeAreaView
      edges={edges}
      style={[styles.safe, { backgroundColor: palette.background }]}
      onTouchStart={touchActivity}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {clipboardBanner ? (
          <View style={[styles.banner, { backgroundColor: palette.primarySoft, borderColor: palette.primary }]}>
            <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '700' }}>
              {clipboardBanner}
            </Text>
          </View>
        ) : null}

        {scroll ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={[
              padded ? styles.scrollPadded : null,
              { paddingBottom: 32 },
            ]}
            keyboardShouldPersistTaps="handled"
            onScrollBeginDrag={touchActivity}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, padded ? styles.scrollPadded : null]}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  banner: {
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  scrollPadded: {
    paddingHorizontal: 16,
    paddingTop: 14,
  },
});
