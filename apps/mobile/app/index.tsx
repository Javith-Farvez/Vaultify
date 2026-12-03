import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ShieldCheck } from 'lucide-react-native';
import { useThemePalette } from '../src/components/ui';

export default function SplashScreen() {
  const palette = useThemePalette();

  return (
    <View style={[styles.container, { backgroundColor: palette.background }]}>
      <Animated.View entering={FadeIn.duration(350)} style={styles.center}>
        <View style={[styles.logoBox, { backgroundColor: palette.primarySoft, borderColor: palette.primary }]}>
          <ShieldCheck size={42} color={palette.primary} />
        </View>
        <Text style={[styles.brand, { color: palette.text }]}>VAULTIFY</Text>
        <Text style={[styles.tagline, { color: palette.textMuted }]}>
          Zero-Knowledge Mobile Security
        </Text>
        <ActivityIndicator style={{ marginTop: 28 }} color={palette.primary} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  center: { alignItems: 'center', paddingHorizontal: 24 },
  logoBox: {
    width: 84,
    height: 84,
    borderRadius: 24,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  brand: { fontSize: 28, fontWeight: '900', letterSpacing: 2 },
  tagline: { fontSize: 14, marginTop: 6 },
});

