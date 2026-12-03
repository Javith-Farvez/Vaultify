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
  StrengthBar,
  useThemePalette,
} from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { evaluatePasswordStrength } from '../../src/lib/security/passwordHealth';

const registerFormSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().trim().email('Enter a valid email address'),
    masterPassword: z
      .string()
      .min(12, 'Master Password must be at least 12 characters')
      .max(128),
    confirmPassword: z.string().min(1, 'Please confirm your Master Password'),
  })
  .refine((data) => data.masterPassword === data.confirmPassword, {
    message: 'Master Passwords do not match',
    path: ['confirmPassword'],
  });

type RegisterForm = z.infer<typeof registerFormSchema>;

export default function RegisterScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const register = useAppStore((s) => s.register);
  const [showPw, setShowPw] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: { name: '', email: '', masterPassword: '', confirmPassword: '' },
  });

  const mpVal = watch('masterPassword');
  const strength = evaluatePasswordStrength(mpVal || '');

  const onSubmit = async (values: RegisterForm) => {
    setServerError(null);
    try {
      await register({
        name: values.name,
        email: values.email,
        masterPassword: values.masterPassword,
      });
      router.replace('/(tabs)/dashboard');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Registration failed');
    }
  };

  return (
    <ScreenShell>
      <ScreenHeader
        title="Create Account"
        subtitle="Master Password creates local keys; we cannot recover a forgotten password"
      />

      <BrandCard>
        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, value } }) => (
            <BrandInput
              label="Full Name"
              value={value}
              onChangeText={onChange}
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
              secureTextEntry={!showPw}
              autoCapitalize="none"
              placeholder="Strong memorable passphrase"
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

        {mpVal ? <StrengthBar score={strength.score} label={strength.label} /> : null}

        <Controller
          control={control}
          name="confirmPassword"
          render={({ field: { onChange, value } }) => (
            <BrandInput
              label="Confirm Master Password"
              value={value}
              onChangeText={onChange}
              secureTextEntry={!showPw}
              autoCapitalize="none"
              placeholder="Repeat Master Password"
              error={errors.confirmPassword?.message}
            />
          )}
        />

        {serverError ? (
          <Text style={{ color: palette.danger, fontSize: 13, marginBottom: 12 }}>
            {serverError}
          </Text>
        ) : null}

        <BrandButton
          title={isSubmitting ? 'Generating Keys & Vault...' : 'Create Zero-Knowledge Vault'}
          loading={isSubmitting}
          onPress={handleSubmit(onSubmit)}
        />
      </BrandCard>

      <View style={{ marginTop: 18, alignItems: 'center' }}>
        <Pressable onPress={() => router.replace('/(auth)/login')}>
          <Text style={{ color: palette.primary, fontWeight: '700', fontSize: 14 }}>
            Already have a Vaultify account? Sign In
          </Text>
        </Pressable>
      </View>
    </ScreenShell>
  );
}

