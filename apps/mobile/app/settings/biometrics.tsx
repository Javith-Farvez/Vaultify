import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Fingerprint, ShieldCheck } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';

export default function BiometricSettingsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const biometricAvailable = useAppStore((s) => s.biometricAvailable);
  const biometricEnabled = useAppStore((s) => s.settings.biometricEnabled);
  const biometricWrappedReady = useAppStore((s) => s.biometricWrappedReady);
  const refreshBiometricStatus = useAppStore((s) => s.refreshBiometricStatus);
  const enableBiometrics = useAppStore((s) => s.enableBiometrics);
  const disableBiometrics = useAppStore((s) => s.disableBiometrics);

  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    refreshBiometricStatus();
  }, [refreshBiometricStatus]);

  const handleToggle = async () => {
    if (busyRef.current || busy) return;
    busyRef.current = true;
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      if (biometricEnabled) {
        await disableBiometrics();
        setMsg('Biometric unlock disabled and wrapped key scrubbed.');
      } else {
        await enableBiometrics();
        setMsg('Biometric unlock enabled via OS Keystore/Keychain wrapping key.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update biometric settings');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <ScreenShell>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={{
            width: 48,
            height: 48,
            borderRadius: 12,
            backgroundColor: palette.surface,
            borderWidth: 1,
            borderColor: palette.cardBorder,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ArrowLeft size={20} color={palette.text} />
        </Pressable>
        <Text style={{ color: palette.text, fontSize: 22, fontWeight: '800' }}>
          Biometric Unlock
        </Text>
      </View>

      <BrandCard style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <Fingerprint size={26} color={palette.accentViolet} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: palette.text, fontWeight: '800', fontSize: 16 }}>
              Status: {biometricEnabled && biometricWrappedReady ? 'Enabled' : 'Disabled'}
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 12 }}>
              Hardware & OS Enrollment: {biometricAvailable ? 'Available' : 'Unavailable'}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
          <ShieldCheck size={16} color={palette.primary} />
          <Text style={{ color: palette.textMuted, fontSize: 12, flex: 1, lineHeight: 18 }}>
            Vaultify never stores your Master Password or unencrypted MEK on disk. When enabled, a
            hardware-gated random wrapping key in SecureStore wraps your vault key with AES-256-GCM
            and unlocks only after native Face ID / Touch ID / Android BiometricPrompt succeeds.
          </Text>
        </View>

        {msg ? <Text style={{ color: palette.primary, fontSize: 12, marginBottom: 10 }}>{msg}</Text> : null}
        {error ? <Text style={{ color: palette.danger, fontSize: 12, marginBottom: 10 }}>{error}</Text> : null}

        <BrandButton
          title={biometricEnabled ? 'Disable Biometric Unlock' : 'Enable Biometric Unlock'}
          variant={biometricEnabled ? 'danger' : 'primary'}
          loading={busy}
          disabled={!biometricEnabled && !biometricAvailable}
          onPress={handleToggle}
        />
      </BrandCard>
    </ScreenShell>
  );
}

