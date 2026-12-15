import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Eye, EyeOff, Fingerprint, Lock } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import {
  BrandButton,
  BrandCard,
  BrandInput,
  ScreenHeader,
  useThemePalette,
} from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';

export default function UnlockScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const biometricEnabled = useAppStore((s) => s.settings.biometricEnabled);
  const biometricWrappedReady = useAppStore((s) => s.biometricWrappedReady);
  const unlockWithMasterPassword = useAppStore((s) => s.unlockWithMasterPassword);
  const unlockWithBiometrics = useAppStore((s) => s.unlockWithBiometrics);
  const logout = useAppStore((s) => s.logout);

  const actionRef = useRef(false);
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePasswordUnlock = async () => {
    if (actionRef.current || loading) return;
    if (!password) {
      setError('Enter your Master Password');
      return;
    }
    actionRef.current = true;
    setError(null);
    setLoading(true);
    try {
      await unlockWithMasterPassword(password);
      setPassword('');
      router.replace('/(tabs)/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect Master Password or locked vault');
    } finally {
      actionRef.current = false;
      setLoading(false);
    }
  };

  const handleBiometricUnlock = async () => {
    if (actionRef.current || loading) return;
    actionRef.current = true;
    setError(null);
    setLoading(true);
    try {
      await unlockWithBiometrics();
      router.replace('/(tabs)/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Biometric unlock failed');
    } finally {
      actionRef.current = false;
      setLoading(false);
    }
  };

  return (
    <ScreenShell>
      <View style={{ alignItems: 'center', marginTop: 18, marginBottom: 18 }}>
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: 20,
            backgroundColor: palette.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 12,
          }}
        >
          <Lock size={28} color={palette.primary} />
        </View>
        <ScreenHeader
          title="Vault Locked"
          subtitle={user ? `Signed in as ${user.email}` : 'Authenticate to decrypt local vault'}
        />
      </View>

      <BrandCard>
        <BrandInput
          label="Master Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!showPw}
          autoCapitalize="none"
          placeholder="Enter Master Password"
          rightElement={
            <Pressable
              onPress={() => setShowPw((v) => !v)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={showPw ? 'Hide Master Password' : 'Show Master Password'}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              {showPw ? (
                <EyeOff size={18} color={palette.textMuted} />
              ) : (
                <Eye size={18} color={palette.textMuted} />
              )}
            </Pressable>
          }
        />

        {error ? (
          <Text accessibilityRole="alert" style={{ color: palette.danger, marginBottom: 12 }}>
            {error}
          </Text>
        ) : null}

        <BrandButton title="Unlock Vault" loading={loading} onPress={handlePasswordUnlock} />

        {biometricEnabled && biometricWrappedReady ? (
          <View style={{ marginTop: 12 }}>
            <BrandButton
              title="Unlock with Biometrics"
              variant="secondary"
              loading={loading}
              onPress={handleBiometricUnlock}
              icon={<Fingerprint size={18} color={palette.accentViolet} />}
            />
          </View>
        ) : null}
      </BrandCard>

      <View style={{ marginTop: 22 }}>
        <BrandButton
          title="Sign Out & Switch Account"
          variant="ghost"
          onPress={async () => {
            await logout();
            router.replace('/welcome');
          }}
        />
      </View>
    </ScreenShell>
  );
}

