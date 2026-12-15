import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ShieldAlert } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import {
  BrandButton,
  BrandCard,
  BrandInput,
  ScreenHeader,
  useThemePalette,
} from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';

export default function TwoFactorScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const pendingEmail = useAppStore((s) => s.pending2FA?.email);
  const verify2FA = useAppStore((s) => s.verify2FA);
  const logout = useAppStore((s) => s.logout);

  const verifyRef = useRef(false);
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async () => {
    if (verifyRef.current || loading) return;
    if (!code.trim()) {
      setError(useRecovery ? 'Enter a recovery code' : 'Enter your 6-digit TOTP code');
      return;
    }
    verifyRef.current = true;
    setError(null);
    setLoading(true);
    try {
      await verify2FA(useRecovery ? { recoveryCode: code.trim() } : { code: code.trim() });
      router.replace('/(tabs)/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : '2FA verification failed');
    } finally {
      verifyRef.current = false;
      setLoading(false);
    }
  };

  return (
    <ScreenShell>
      <ScreenHeader
        title="Two-Factor Verification"
        subtitle={pendingEmail ? `Verifying session for ${pendingEmail}` : 'Enter authenticator code'}
      />

      <BrandCard>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <ShieldAlert size={20} color={palette.accentViolet} />
          <Text style={{ color: palette.textMuted, fontSize: 13, flex: 1 }}>
            {useRecovery
              ? 'Use one of your single-use backup recovery codes.'
              : 'Open your authenticator app and enter the 6-digit verification code.'}
          </Text>
        </View>

        <BrandInput
          label={useRecovery ? 'Backup Recovery Code' : '6-Digit Authenticator Code'}
          value={code}
          onChangeText={setCode}
          autoCapitalize={useRecovery ? 'characters' : 'none'}
          keyboardType={useRecovery ? 'default' : 'number-pad'}
          maxLength={useRecovery ? 32 : 6}
          placeholder={useRecovery ? 'ABCD-1234-...' : '123456'}
        />

        {error ? (
          <Text accessibilityRole="alert" style={{ color: palette.danger, marginBottom: 12 }}>
            {error}
          </Text>
        ) : null}

        <BrandButton title="Verify & Unlock Vault" loading={loading} onPress={handleVerify} />

        <View style={{ marginTop: 14, alignItems: 'center' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              useRecovery ? 'Use 6-digit authenticator code instead' : 'Use a recovery code instead'
            }
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}
            onPress={() => {
              setUseRecovery((v) => !v);
              setCode('');
              setError(null);
            }}
          >
            <Text style={{ color: palette.accentViolet, fontWeight: '700', fontSize: 13 }}>
              {useRecovery ? 'Use 6-digit authenticator code instead' : 'Use a recovery code instead'}
            </Text>
          </Pressable>
        </View>
      </BrandCard>

      <View style={{ marginTop: 18 }}>
        <BrandButton
          title="Cancel Sign In"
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

