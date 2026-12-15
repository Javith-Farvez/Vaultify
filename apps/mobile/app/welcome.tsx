import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Fingerprint, KeyRound, Lock, ShieldCheck } from 'lucide-react-native';
import { ScreenShell } from '../src/components/ScreenShell';
import { BrandButton, BrandCard, BrandInput, useThemePalette } from '../src/components/ui';
import { useAppStore } from '../src/store/useAppStore';
import { validateApiBaseUrl } from '../src/lib/network/apiUrl';
import { mobileApi } from '../src/services/api';

export default function WelcomeScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const apiUrl = useAppStore((s) => s.settings.apiUrl);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const sessionNotice = useAppStore((s) => s.syncError);
  const clearSessionNotice = useAppStore((s) => s.clearSessionNotice);
  const testingRef = useRef(false);
  const [serverUrl, setServerUrl] = useState(apiUrl);
  const [savedNotice, setSavedNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    setServerUrl(apiUrl);
  }, [apiUrl]);

  const handleSaveServer = async () => {
    setSavedNotice(null);
    try {
      const normalized = validateApiBaseUrl(serverUrl);
      await updateSettings({ apiUrl: normalized });
      setServerUrl(normalized);
      setSavedNotice({ ok: true, text: `Saved API endpoint: ${normalized}` });
    } catch (err) {
      setSavedNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Invalid Vaultify server URL',
      });
    }
  };

  const handleTestServer = async () => {
    if (testingRef.current || testing) return;
    testingRef.current = true;
    setSavedNotice(null);
    setTesting(true);
    try {
      const normalized = validateApiBaseUrl(serverUrl);
      await updateSettings({ apiUrl: normalized });
      setServerUrl(normalized);
      await mobileApi.checkHealth(normalized);
      setSavedNotice({ ok: true, text: `Connected successfully to ${normalized}` });
    } catch (err) {
      setSavedNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to reach Vaultify server',
      });
    } finally {
      testingRef.current = false;
      setTesting(false);
    }
  };

  return (
    <ScreenShell>
      {sessionNotice ? (
        <BrandCard
          style={{
            marginBottom: 14,
            borderColor: palette.warning,
            backgroundColor: palette.warningSoft,
          }}
        >
          <Text
            accessibilityRole="alert"
            style={{ color: palette.text, fontWeight: '800', fontSize: 13 }}
          >
            {sessionNotice}
          </Text>
          <View style={{ marginTop: 8 }}>
            <BrandButton
              title="Dismiss Notice"
              variant="ghost"
              accessibilityLabel="Dismiss session expiration notice"
              onPress={clearSessionNotice}
            />
          </View>
        </BrandCard>
      ) : null}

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
          placeholder="https://api.example.com/api"
        />
        <BrandButton title="Save API Endpoint" variant="secondary" onPress={handleSaveServer} />
        <View style={{ height: 8 }} />
        <BrandButton
          title={testing ? 'Connecting (Render wake may take 20–35s)...' : 'Test Connection'}
          variant="ghost"
          loading={testing}
          onPress={handleTestServer}
        />
        {savedNotice ? (
          <Text
            style={{
              color: savedNotice.ok ? palette.primary : palette.danger,
              fontSize: 12,
              marginTop: 8,
            }}
          >
            {savedNotice.text}
          </Text>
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

