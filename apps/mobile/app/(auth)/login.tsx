import React, { useState } from 'react';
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

  const onSubmit = async (values: LoginForm) => {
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
    }
  };

  return (
    <ScreenShell>
      <ScreenHeader
        title="Sign In"
        subtitle="Zero-knowledge challenge-response authentication"
      />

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
                <Pressable onPress={() => setShowPw((v) => !v)} hitSlop={8}>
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

        {serverError ? (
          <Text style={{ color: palette.danger, fontSize: 13, marginBottom: 12 }}>
            {serverError}
          </Text>
        ) : null}

        <BrandButton
          title={isSubmitting ? 'Deriving Local Keys...' : 'Unlock & Sign In'}
          loading={isSubmitting}
          onPress={handleSubmit(onSubmit)}
        />
      </BrandCard>

      <View style={{ marginTop: 18, alignItems: 'center', gap: 10 }}>
        <Pressable onPress={() => router.replace('/(auth)/register')}>
          <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 14 }}>
            Need an account? Register now
          </Text>
        </Pressable>
        <Pressable onPress={() => router.replace('/welcome')}>
          <Text style={{ color: palette.textMuted, fontSize: 13 }}>Change Server API URL</Text>
        </Pressable>
      </View>
    </ScreenShell>
  );
}

