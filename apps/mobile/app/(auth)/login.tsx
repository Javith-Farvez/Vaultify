import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import {
  BrandButton,
  BrandCard,
  BrandInput,
  ScreenHeader,
  useThemePalette,
} from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';

const loginFormSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  masterPassword: z.string().min(1, 'Master Password is required'),
});

type LoginForm = z.infer<typeof loginFormSchema>;

export default function LoginScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const login = useAppStore((s) => s.login);
  const apiUrl = useAppStore((s) => s.settings.apiUrl);
  const sessionNotice = useAppStore((s) => s.syncError);
  const clearSessionNotice = useAppStore((s) => s.clearSessionNotice);
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: { email: '', masterPassword: '' },
  });

  const busy = submitting || isSubmitting;

  const onSubmit = async (values: LoginForm) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setServerError(null);
    try {
      const outcome = await login(values);
      if (outcome === 'requires_2fa') {
        router.replace('/(auth)/two-factor');
      } else {
        router.replace('/(tabs)/dashboard');
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
      submittingRef.current = false;
    }
  };

  return (
    <ScreenShell>
      <ScreenHeader
        title="Sign In"
        subtitle="Zero-knowledge challenge-response authentication"
      />

      {sessionNotice ? (
        <BrandCard
          style={{
            marginBottom: 14,
            borderColor: palette.warning,
            backgroundColor: palette.warningSoft,
          }}
        >
          <Text accessibilityRole="alert" style={{ color: palette.text, fontWeight: '700', fontSize: 13 }}>
            {sessionNotice}
          </Text>
          <View style={{ marginTop: 6 }}>
            <BrandButton
              title="Dismiss"
              variant="ghost"
              accessibilityLabel="Dismiss session notice"
              onPress={clearSessionNotice}
            />
          </View>
        </BrandCard>
      ) : null}

      <BrandCard>
        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, value } }) => (
            <BrandInput
              label="Account Email"
              value={value}
              onChangeText={onChange}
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
              label="Master Password"
              value={value}
              onChangeText={onChange}
              secureTextEntry={!showPw}
              autoCapitalize="none"
              placeholder="Derived locally — never transmitted"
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

        {!apiUrl ? (
          <Text style={{ color: palette.warning, fontSize: 12, marginBottom: 10 }}>
            Server URL not configured yet. Tap "Change Server API URL" below to set your HTTPS or LAN endpoint.
          </Text>
        ) : null}

        {serverError ? (
          <Text accessibilityRole="alert" style={{ color: palette.danger, fontSize: 13, marginBottom: 12 }}>
            {serverError}
          </Text>
        ) : null}

        <BrandButton
          title={busy ? 'Deriving Local Keys & Connecting...' : 'Unlock & Sign In'}
          loading={busy}
          onPress={handleSubmit(onSubmit)}
        />
      </BrandCard>

      <View style={{ marginTop: 18, alignItems: 'center', gap: 10 }}>
        <Pressable
          onPress={() => router.replace('/(auth)/register')}
          accessibilityRole="button"
          accessibilityLabel="Need an account? Register now"
          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}
        >
          <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 14 }}>
            Need an account? Register now
          </Text>
        </Pressable>
        <Pressable
          onPress={() => router.replace('/welcome')}
          accessibilityRole="button"
          accessibilityLabel="Change Server API URL"
          style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}
        >
          <Text style={{ color: palette.textMuted, fontSize: 13 }}>Change Server API URL</Text>
        </Pressable>
      </View>
    </ScreenShell>
  );
}

