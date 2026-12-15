import React, { useEffect, useRef, useState } from 'react';
import { Image, Linking, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import {
  BrandButton,
  BrandCard,
  BrandInput,
  useThemePalette,
} from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { copySensitiveWithAutoClear } from '../../src/hooks/useMobileSecurityLifecycle';

interface TransientSetupState {
  secret: string;
  otpAuthUrl: string;
  qrCodeDataUrl?: string;
  recoveryCodes: string[];
}

export default function TwoFactorSettingsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const setupTwoFactor = useAppStore((s) => s.setupTwoFactor);
  const enableTwoFactor = useAppStore((s) => s.enableTwoFactor);
  const disableTwoFactor = useAppStore((s) => s.disableTwoFactor);
  const regenerateRecoveryCodes = useAppStore((s) => s.regenerateTwoFactorRecoveryCodes);

  const twoFactorEnabled = Boolean(user?.twoFactorEnabled);
  const actionRef = useRef(false);

  const [busy, setBusy] = useState(false);
  const [setupData, setSetupData] = useState<TransientSetupState | null>(null);
  const [revealSecret, setRevealSecret] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [freshRecoveryCodes, setFreshRecoveryCodes] = useState<string[] | null>(null);

  const [reauthMode, setReauthMode] = useState<'code' | 'password'>('code');
  const [reauthCode, setReauthCode] = useState('');
  const [reauthPassword, setReauthPassword] = useState('');
  const [showReauthPassword, setShowReauthPassword] = useState(false);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scrubTransientSecrets = () => {
    setSetupData(null);
    setRevealSecret(false);
    setVerifyCode('');
    setFreshRecoveryCodes(null);
    setReauthPassword('');
  };

  useEffect(() => {
    return () => {
      // Wipe transient setup secret, QR URI, and recovery codes when leaving screen
      setSetupData(null);
      setFreshRecoveryCodes(null);
      setReauthPassword('');
    };
  }, []);

  const handleStartSetup = async () => {
    if (actionRef.current || busy) return;
    actionRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await setupTwoFactor();
      setSetupData(res);
      setRevealSecret(false);
      setVerifyCode('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to initiate 2FA setup');
    } finally {
      actionRef.current = false;
      setBusy(false);
    }
  };

  const handleEnable = async () => {
    if (actionRef.current || busy) return;
    if (!/^\d{6}$/.test(verifyCode.trim())) {
      setErrorMsg('Enter the 6-digit code shown in your authenticator app.');
      return;
    }
    actionRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const codesToSave = setupData?.recoveryCodes || [];
      await enableTwoFactor(verifyCode.trim());
      // Wipe TOTP setup secret & QR code immediately after activation; show one-time recovery codes
      setSetupData(null);
      setRevealSecret(false);
      setVerifyCode('');
      if (codesToSave.length > 0) {
        setFreshRecoveryCodes(codesToSave);
      }
      setStatusMsg(
        'Two-Factor Authentication is now active. Store your one-time recovery codes safely before leaving this screen.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed. Check code and retry.');
    } finally {
      actionRef.current = false;
      setBusy(false);
    }
  };

  const buildReauthInput = () => {
    if (reauthMode === 'code') {
      if (!reauthCode.trim()) {
        throw new Error('Enter your 6-digit authenticator code or a recovery code.');
      }
      return { code: reauthCode.trim() };
    }
    if (!reauthPassword) {
      throw new Error('Enter your Master Password to confirm.');
    }
    return { masterPassword: reauthPassword };
  };

  const handleRegenerateCodes = async () => {
    if (actionRef.current || busy) return;
    setErrorMsg(null);
    setStatusMsg(null);
    let input: { code?: string; masterPassword?: string };
    try {
      input = buildReauthInput();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reauthentication required');
      return;
    }

    actionRef.current = true;
    setBusy(true);
    try {
      const codes = await regenerateRecoveryCodes(input);
      setFreshRecoveryCodes(codes);
      setReauthCode('');
      setReauthPassword('');
      setStatusMsg('10 new recovery codes generated. Previous codes are now invalid.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to regenerate recovery codes');
    } finally {
      actionRef.current = false;
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    if (actionRef.current || busy) return;
    setErrorMsg(null);
    setStatusMsg(null);
    let input: { code?: string; masterPassword?: string };
    try {
      input = buildReauthInput();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reauthentication required');
      return;
    }

    actionRef.current = true;
    setBusy(true);
    try {
      await disableTwoFactor(input);
      scrubTransientSecrets();
      setReauthCode('');
      setStatusMsg('Two-Factor Authentication has been disabled for this account.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to disable 2FA');
    } finally {
      actionRef.current = false;
      setBusy(false);
    }
  };

  const handleOpenAuthenticator = async () => {
    if (!setupData?.otpAuthUrl) return;
    try {
      const supported = await Linking.canOpenURL(setupData.otpAuthUrl);
      if (supported) {
        await Linking.openURL(setupData.otpAuthUrl);
      } else {
        setErrorMsg('No authenticator app handler found. Use the QR code or manual key below.');
      }
    } catch {
      setErrorMsg('Unable to open authenticator app automatically.');
    }
  };

  return (
    <ScreenShell>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 }}>
        <Pressable
          onPress={() => {
            scrubTransientSecrets();
            router.back();
          }}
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
        <View style={{ flex: 1 }}>
          <Text style={{ color: palette.text, fontSize: 22, fontWeight: '800' }}>
            Two-Factor Auth (2FA)
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 12 }}>
            TOTP authenticator protection & single-use recovery codes
          </Text>
        </View>
      </View>

      <BrandCard style={{ marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {twoFactorEnabled ? (
            <ShieldCheck size={26} color={palette.primary} />
          ) : (
            <ShieldOff size={26} color={palette.warning} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={{ color: palette.text, fontWeight: '800', fontSize: 16 }}>
              Status: {twoFactorEnabled ? 'Enabled (Protected)' : 'Disabled'}
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
              {twoFactorEnabled
                ? 'Sign-ins require a 6-digit authenticator code or single-use recovery code.'
                : 'Add authenticator TOTP verification alongside your zero-knowledge Master Password.'}
            </Text>
          </View>
        </View>
      </BrandCard>

      {statusMsg ? (
        <BrandCard
          style={{
            marginBottom: 14,
            borderColor: palette.primary,
            backgroundColor: palette.primarySoft,
          }}
        >
          <Text accessibilityRole="alert" style={{ color: palette.primary, fontSize: 13, fontWeight: '700' }}>
            {statusMsg}
          </Text>
        </BrandCard>
      ) : null}

      {errorMsg ? (
        <BrandCard
          style={{
            marginBottom: 14,
            borderColor: palette.danger,
            backgroundColor: palette.dangerSoft,
          }}
        >
          <Text accessibilityRole="alert" style={{ color: palette.danger, fontSize: 13, fontWeight: '700' }}>
            {errorMsg}
          </Text>
        </BrandCard>
      ) : null}

      {freshRecoveryCodes && freshRecoveryCodes.length > 0 ? (
        <BrandCard
          style={{
            marginBottom: 14,
            borderColor: palette.warning,
            backgroundColor: palette.warningSoft,
          }}
        >
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 6 }}>
            Save Your Single-Use Recovery Codes
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 10 }}>
            Shown once in memory and cleared when you close this screen. Each code works once if
            you lose access to your authenticator app.
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {freshRecoveryCodes.map((rc) => (
              <View
                key={rc}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 8,
                  backgroundColor: palette.surface,
                  borderWidth: 1,
                  borderColor: palette.cardBorder,
                }}
              >
                <Text selectable style={{ color: palette.text, fontWeight: '700', fontSize: 12 }}>
                  {rc}
                </Text>
              </View>
            ))}
          </View>
          <BrandButton
            title="Copy Recovery Codes (30s Clear)"
            variant="secondary"
            icon={<Copy size={16} color={palette.text} />}
            onPress={() =>
              copySensitiveWithAutoClear('2FA recovery codes', freshRecoveryCodes.join('\n'))
            }
          />
          <View style={{ height: 8 }} />
          <BrandButton
            title="I Saved My Codes — Clear From Screen"
            variant="ghost"
            onPress={() => setFreshRecoveryCodes(null)}
          />
        </BrandCard>
      ) : null}

      {!twoFactorEnabled && !setupData ? (
        <BrandCard>
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 8 }}>
            Enroll Authenticator App
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 12, lineHeight: 18, marginBottom: 14 }}>
            Vaultify generates an ephemeral TOTP setup secret (never stored in device SecureStore)
            compatible with Google Authenticator, Aegis, Ente Auth, or 1Password.
          </Text>
          <BrandButton
            title={busy ? 'Preparing TOTP Setup...' : 'Start 2FA Setup'}
            loading={busy}
            disabled={busy}
            icon={<ShieldCheck size={16} color={palette.onPrimary} />}
            onPress={handleStartSetup}
          />
        </BrandCard>
      ) : null}

      {!twoFactorEnabled && setupData ? (
        <BrandCard>
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 6 }}>
            Step 1: Add Key to Authenticator App
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 12 }}>
            Open your authenticator app directly or copy the masked setup key below.
          </Text>

          {setupData.qrCodeDataUrl ? (
            <View style={{ alignItems: 'center', marginBottom: 14 }}>
              <Image
                source={{ uri: setupData.qrCodeDataUrl }}
                accessibilityLabel="Two-Factor Authenticator QR code"
                style={{ width: 180, height: 180, borderRadius: 12, backgroundColor: '#F5F7F5' }}
              />
            </View>
          ) : null}

          <BrandButton
            title="Open Authenticator App"
            variant="secondary"
            icon={<ExternalLink size={16} color={palette.text} />}
            onPress={handleOpenAuthenticator}
          />

          <View
            style={{
              marginTop: 12,
              marginBottom: 14,
              padding: 12,
              borderRadius: 12,
              backgroundColor: palette.surfaceAlt,
              borderWidth: 1,
              borderColor: palette.cardBorder,
            }}
          >
            <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '700', marginBottom: 6 }}>
              Manual Setup Key (Keep Confidential)
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text
                selectable={revealSecret}
                style={{ color: palette.text, fontWeight: '700', fontSize: 13, flex: 1 }}
              >
                {revealSecret ? setupData.secret : '•••• •••• •••• •••• ••••'}
              </Text>
              <Pressable
                onPress={() => setRevealSecret((v) => !v)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={revealSecret ? 'Hide setup key' : 'Reveal setup key'}
                style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                {revealSecret ? (
                  <EyeOff size={18} color={palette.textMuted} />
                ) : (
                  <Eye size={18} color={palette.textMuted} />
                )}
              </Pressable>
              <Pressable
                onPress={() => copySensitiveWithAutoClear('TOTP setup key', setupData.secret)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Copy setup key with 30 second auto-clear"
                style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <Copy size={18} color={palette.primary} />
              </Pressable>
            </View>
          </View>

          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 8 }}>
            Step 2: Confirm 6-Digit Code
          </Text>
          <BrandInput
            label="6-Digit Authenticator Code"
            value={verifyCode}
            onChangeText={setVerifyCode}
            keyboardType="number-pad"
            maxLength={6}
            placeholder="123456"
            editable={!busy}
          />
          <BrandButton
            title={busy ? 'Activating 2FA...' : 'Verify & Enable 2FA'}
            loading={busy}
            disabled={busy}
            onPress={handleEnable}
          />
          <View style={{ height: 8 }} />
          <BrandButton
            title="Cancel Setup"
            variant="ghost"
            disabled={busy}
            onPress={scrubTransientSecrets}
          />
        </BrandCard>
      ) : null}

      {twoFactorEnabled ? (
        <BrandCard>
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 6 }}>
            Manage Active 2FA Protection
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 12 }}>
            Reauthenticate using either a 6-digit authenticator/recovery code or a zero-knowledge
            Master Password challenge.
          </Text>

          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
            {(['code', 'password'] as const).map((m) => {
              const active = reauthMode === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => {
                    setReauthMode(m);
                    setErrorMsg(null);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    m === 'code'
                      ? 'Verify with TOTP or recovery code'
                      : 'Verify with Master Password challenge'
                  }
                  accessibilityState={{ selected: active }}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? palette.primary : palette.surfaceAlt,
                    borderWidth: 1,
                    borderColor: active ? palette.primary : palette.cardBorder,
                  }}
                >
                  <Text
                    style={{
                      color: active ? palette.onPrimary : palette.textMuted,
                      fontWeight: '700',
                      fontSize: 12,
                    }}
                  >
                    {m === 'code' ? 'TOTP / Recovery Code' : 'Master Password'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {reauthMode === 'code' ? (
            <BrandInput
              label="6-Digit Code or Recovery Code"
              value={reauthCode}
              onChangeText={setReauthCode}
              autoCapitalize="characters"
              placeholder="123456 or ABCD1234-EFGH5678"
              editable={!busy}
            />
          ) : (
            <BrandInput
              label="Current Master Password"
              value={reauthPassword}
              onChangeText={setReauthPassword}
              secureTextEntry={!showReauthPassword}
              autoCapitalize="none"
              placeholder="Verified locally via ZK challenge"
              editable={!busy}
              rightElement={
                <Pressable
                  onPress={() => setShowReauthPassword((v) => !v)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showReauthPassword ? 'Hide Master Password' : 'Show Master Password'
                  }
                  style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  {showReauthPassword ? (
                    <EyeOff size={18} color={palette.textMuted} />
                  ) : (
                    <Eye size={18} color={palette.textMuted} />
                  )}
                </Pressable>
              }
            />
          )}

          <BrandButton
            title={busy ? 'Processing...' : 'Regenerate 10 Recovery Codes'}
            variant="secondary"
            loading={busy}
            disabled={busy}
            icon={<RefreshCw size={16} color={palette.text} />}
            onPress={handleRegenerateCodes}
          />
          <View style={{ height: 10 }} />
          <BrandButton
            title="Disable Two-Factor Authentication"
            variant="danger"
            loading={busy}
            disabled={busy}
            icon={<KeyRound size={16} color={palette.danger} />}
            onPress={handleDisable}
          />
        </BrandCard>
      ) : null}
    </ScreenShell>
  );
}

