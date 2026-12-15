import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Controller, FieldErrors, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Server } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import {
  BrandButton,
  BrandCard,
  BrandInput,
  ScreenHeader,
  StrengthBar,
  useThemePalette,
} from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { evaluatePasswordStrength } from '../../src/lib/security/passwordHealth';
import { validateApiBaseUrl } from '../../src/lib/network/apiUrl';
import { mobileApi } from '../../src/services/api';
import { registerFormSchema, RegisterFormValues } from '../../src/lib/validation/registerSchema';
import { logRegistrationStage } from '../../src/lib/diagnostics/devLogger';
import {
  executeCreateAccountSubmit,
  extractFirstValidationMessage,
} from '../../src/lib/auth/registerSubmit';

type RegisterForm = RegisterFormValues;

export default function RegisterScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const register = useAppStore((s) => s.register);
  const apiUrl = useAppStore((s) => s.settings.apiUrl);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const submittingRef = useRef(false);
  const testingServerRef = useRef(false);

  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const [showServerConfig, setShowServerConfig] = useState(!apiUrl);
  const [serverDraft, setServerDraft] = useState(apiUrl);
  const [serverCheckStatus, setServerCheckStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [testingServer, setTestingServer] = useState(false);

  useEffect(() => {
    setServerDraft(apiUrl);
    if (!apiUrl) {
      setShowServerConfig(true);
    }
  }, [apiUrl]);

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerFormSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: { name: '', email: '', masterPassword: '', confirmPassword: '' },
  });

  const mpVal = watch('masterPassword');
  const strength = evaluatePasswordStrength(mpVal || '');

  const handleSaveAndTestServer = async () => {
    if (testingServerRef.current || testingServer) return;
    testingServerRef.current = true;
    setServerCheckStatus(null);
    setServerError(null);
    setTestingServer(true);
    try {
      const normalized = validateApiBaseUrl(serverDraft);
      await updateSettings({ apiUrl: normalized });
      setServerDraft(normalized);
      await mobileApi.checkHealth(normalized);
      setServerCheckStatus({
        ok: true,
        message: `Connected to ${normalized}`,
      });
    } catch (err) {
      setServerCheckStatus({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to reach Vaultify server',
      });
    } finally {
      testingServerRef.current = false;
      setTestingServer(false);
    }
  };

  const onInvalid = (fieldErrors: FieldErrors<RegisterForm>) => {
    setServerError(extractFirstValidationMessage(fieldErrors));
  };

  const onSubmit = async (values: RegisterForm) => {
    await executeCreateAccountSubmit(values, {
      submittingRef,
      isBusy: () => busy,
      setBusy,
      setServerError,
      setSuccessNotice,
      setProgressText,
      setShowServerConfig,
      registerAccount: register,
      isUnlocked: () => useAppStore.getState().status === 'unlocked',
      onNavigateDashboard: () => router.replace('/(tabs)/dashboard'),
    });
  };

  return (
    <ScreenShell>
      <ScreenHeader
        title="Create Account"
        subtitle="Master Password creates local keys; we cannot recover a forgotten password"
      />

      <BrandCard style={{ marginBottom: 14 }}>
        <Pressable
          onPress={() => setShowServerConfig((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={
            showServerConfig ? 'Hide server endpoint settings' : 'Configure Vaultify server endpoint'
          }
          style={{
            minHeight: 44,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            <Server size={16} color={apiUrl ? palette.primary : palette.warning} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '700' }}>
                Vaultify Backend Server
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  color: apiUrl ? palette.text : palette.warning,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {apiUrl || 'Not configured — tap to set Server URL'}
              </Text>
            </View>
          </View>
          <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '700' }}>
            {showServerConfig ? 'Hide' : 'Configure'}
          </Text>
        </Pressable>

        {showServerConfig ? (
          <View style={{ marginTop: 12 }}>
            <BrandInput
              label="Backend API URL (HTTPS or PC LAN IP)"
              value={serverDraft}
              onChangeText={(v) => {
                setServerDraft(v);
                setServerCheckStatus(null);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="https://api.example.com/api"
            />
            <BrandButton
              title={
                testingServer ? 'Connecting (cold start up to 35s)...' : 'Save & Test Connection'
              }
              variant="secondary"
              loading={testingServer}
              onPress={handleSaveAndTestServer}
            />
            {serverCheckStatus ? (
              <Text
                style={{
                  color: serverCheckStatus.ok ? palette.primary : palette.danger,
                  fontSize: 12,
                  marginTop: 8,
                }}
              >
                {serverCheckStatus.message}
              </Text>
            ) : null}
          </View>
        ) : null}
      </BrandCard>

      <BrandCard>
        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, value } }) => (
            <BrandInput
              label="Full Name *"
              value={value}
              onChangeText={onChange}
              editable={!busy}
              placeholder="Alex Mercer"
              error={errors.name?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, value } }) => (
            <BrandInput
              label="Email Address"
              value={value}
              onChangeText={onChange}
              editable={!busy}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="alex@example.com"
              error={errors.email?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="masterPassword"
          render={({ field: { onChange, value } }) => (
            <BrandInput
              label="Master Password (min 12 chars)"
              value={value}
              onChangeText={onChange}
              editable={!busy}
              secureTextEntry={!showPw}
              autoCapitalize="none"
              placeholder="Strong memorable passphrase"
              error={errors.masterPassword?.message}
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
          )}
        />

        {mpVal ? <StrengthBar score={strength.score} label={strength.label} /> : null}

        <Controller
          control={control}
          name="confirmPassword"
          render={({ field: { onChange, value } }) => (
            <BrandInput
              label="Confirm Master Password"
              value={value}
              onChangeText={onChange}
              editable={!busy}
              secureTextEntry={!showPw}
              autoCapitalize="none"
              placeholder="Repeat Master Password"
              error={errors.confirmPassword?.message}
            />
          )}
        />

        {progressText ? (
          <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 10 }}>
            {progressText}
          </Text>
        ) : null}

        {serverError ? (
          <View
            accessibilityRole="alert"
            style={{
              backgroundColor: palette.dangerSoft,
              borderColor: palette.danger,
              borderWidth: 1,
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 10,
              marginBottom: 12,
            }}
          >
            <Text style={{ color: palette.danger, fontSize: 13, fontWeight: '700' }}>
              {serverError}
            </Text>
          </View>
        ) : null}

        {successNotice ? (
          <Text style={{ color: palette.primary, fontSize: 13, fontWeight: '700', marginBottom: 12 }}>
            {successNotice}
          </Text>
        ) : null}

        <BrandButton
          title={busy ? 'Creating Account...' : 'Create Account'}
          loading={busy}
          disabled={busy}
          onPress={() => {
            logRegistrationStage('ui.create_account.button_tap', {
              hasServerUrl: Boolean(apiUrl),
              busy,
            });
            handleSubmit(onSubmit, onInvalid)();
          }}
        />
      </BrandCard>

      <View style={{ marginTop: 18, alignItems: 'center' }}>
        <Pressable
          onPress={() => !busy && router.replace('/(auth)/login')}
          accessibilityRole="button"
          accessibilityLabel="Already have a Vaultify account? Sign In"
          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}
        >
          <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 14 }}>
            Already have a Vaultify account? Sign In
          </Text>
        </Pressable>
      </View>
    </ScreenShell>
  );
}

