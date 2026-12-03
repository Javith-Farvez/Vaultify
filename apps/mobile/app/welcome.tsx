import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Fingerprint, KeyRound, Lock, ShieldCheck } from 'lucide-react-native';
import { ScreenShell } from '../src/components/ScreenShell';
import { BrandButton, BrandCard, BrandInput, useThemePalette } from '../src/components/ui';
import { useAppStore } from '../src/store/useAppStore';

export default function WelcomeScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const apiUrl = useAppStore((s) => s.settings.apiUrl);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [serverUrl, setServerUrl] = useState(apiUrl);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleSaveServer = async () => {
    await updateSettings({ apiUrl: serverUrl.trim() });
    setSavedNotice('API endpoint updated');
  };

  return (
    <ScreenShell>
      <Animated.View entering={FadeInDown.duration(350)} style={styles.hero}>
        <View style={[styles.badge, { backgroundColor: palette.primarySoft }]}>
          <ShieldCheck size={20} color={palette.primary} />
          <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 12 }}>
            CLIENT-SIDE AES-256-GCM
          </Text>
        </View>

        <Text style={[styles.title, { color: palette.text }]}>
          Your Vault. Strictly Encrypted on Your Device.
        </Text>
        <Text style={[styles.subtitle, { color: palette.textMuted }]}>
          Vaultify derives keys locally using PBKDF2-HMAC-SHA256 (600,000 iterations). Your Master
          Password never leaves this device.
        </Text>
      </Animated.View>

      <BrandCard style={{ marginBottom: 16 }}>
        <FeatureLine
          icon={<Lock size={18} color={palette.primary} />}
          title="Zero-Knowledge Sync"
          desc="Only encrypted blobs sync with your Vaultify backend."
        />
        <FeatureLine
          icon={<Fingerprint size={18} color={palette.accentViolet} />}
          title="Hardware-Gated Biometrics"
          desc="Biometric unlock releases a wrapped device key without storing passwords."
        />
        <FeatureLine
          icon={<KeyRound size={18} color={palette.primary} />}
          title="Auto-Lock & Capture Defense"
          desc="Locks automatically on background or timeout and protects sensitive screens."
        />
      </BrandCard>

      <BrandCard style={{ marginBottom: 20 }}>
        <BrandInput
          label="Vaultify Backend API URL"
          value={serverUrl}
          onChangeText={(v) => {
            setServerUrl(v);
            setSavedNotice(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://your-vaultify-api.example/api"
        />
        <BrandButton title="Save API Endpoint" variant="secondary" onPress={handleSaveServer} />
        {savedNotice ? (
          <Text style={{ color: palette.primary, fontSize: 12, marginTop: 8 }}>{savedNotice}</Text>
        ) : null}
      </BrandCard>

      <BrandButton title="Sign In to Existing Vault" onPress={() => router.push('/(auth)/login')} />
      <View style={{ height: 10 }} />
      <BrandButton
        title="Create New Account"
        variant="secondary"
        onPress={() => router.push('/(auth)/register')}
      />
    </ScreenShell>
  );
}

function FeatureLine({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  const palette = useThemePalette();
  return (
    <View style={styles.featureRow}>
      <View style={[styles.featureIcon, { backgroundColor: palette.surfaceAlt }]}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 }}>{title}</Text>
        <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>{desc}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { marginTop: 8, marginBottom: 20 },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
    marginBottom: 14,
  },
  title: { fontSize: 28, fontWeight: '900', lineHeight: 34 },
  subtitle: { fontSize: 14, lineHeight: 20, marginTop: 10 },
  featureRow: { flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 14 },
  featureIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

