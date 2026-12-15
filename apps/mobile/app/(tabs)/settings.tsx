import React from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, Download, Fingerprint, Lock, ShieldCheck, User } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, ScreenHeader, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { requestNotificationPermission } from '../../src/services/notifications';

const TIMEOUT_OPTIONS: Array<1 | 5 | 10 | 15 | 30> = [1, 5, 10, 15, 30];

export default function SettingsScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const lockVault = useAppStore((s) => s.lockVault);

  const handleToggleNotifications = async (nextEnabled: boolean) => {
    if (nextEnabled) {
      const granted = await requestNotificationPermission();
      await updateSettings({
        notificationPrefs: { ...settings.notificationPrefs, enabled: granted },
      });
    } else {
      await updateSettings({
        notificationPrefs: { ...settings.notificationPrefs, enabled: false },
      });
    }
  };

  return (
    <ScreenShell>
      <ScreenHeader
        title="Settings"
        subtitle="Security controls, biometrics, backup, and account preferences"
      />

      <BrandCard style={{ marginBottom: 14 }}>
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 10 }}>
          Auto-Lock & Runtime Protection
        </Text>

        <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 8 }}>
          Inactivity Auto-Lock Timeout
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          {TIMEOUT_OPTIONS.map((mins) => {
            const active = settings.autoLockMinutes === mins;
            return (
              <Pressable
                key={mins}
                onPress={() => updateSettings({ autoLockMinutes: mins })}
                accessibilityRole="button"
                accessibilityLabel={`Auto-lock after ${mins} minutes`}
                accessibilityState={{ selected: active }}
                style={{
                  flex: 1,
                  minHeight: 44,
                  justifyContent: 'center',
                  paddingVertical: 8,
                  borderRadius: 10,
                  alignItems: 'center',
                  backgroundColor: active ? palette.primary : palette.surfaceAlt,
                }}
              >
                <Text style={{ color: active ? palette.onPrimary : palette.textMuted, fontWeight: '700', fontSize: 12 }}>
                  {mins}m
                </Text>
              </Pressable>
            );
          })}
        </View>

        <RowToggle
          label="Lock Immediately on Background"
          value={settings.lockOnBackground}
          onChange={(v) => updateSettings({ lockOnBackground: v })}
        />
        <RowToggle
          label="Screenshot Protection (FLAG_SECURE)"
          value={settings.screenshotProtection}
          onChange={(v) => updateSettings({ screenshotProtection: v })}
        />
        <RowToggle
          label="Dark Theme"
          value={settings.theme === 'dark'}
          onChange={(v) => updateSettings({ theme: v ? 'dark' : 'light' })}
        />
      </BrandCard>

      <BrandCard style={{ marginBottom: 14 }}>
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 6 }}>
          Privacy-Safe Notifications
        </Text>
        <Text style={{ color: palette.textMuted, fontSize: 11, marginBottom: 8 }}>
          Alerts never contain credentials, passwords, or item metadata.
        </Text>
        <RowToggle
          label="Enable Security Notifications"
          value={settings.notificationPrefs.enabled}
          onChange={handleToggleNotifications}
        />
        {settings.notificationPrefs.enabled ? (
          <>
            <RowToggle
              label="New Sign-In Alerts"
              value={settings.notificationPrefs.newLogin}
              onChange={(v) =>
                updateSettings({ notificationPrefs: { ...settings.notificationPrefs, newLogin: v } })
              }
            />
            <RowToggle
              label="2FA / Password Changes"
              value={settings.notificationPrefs.securityChanges}
              onChange={(v) =>
                updateSettings({
                  notificationPrefs: { ...settings.notificationPrefs, securityChanges: v },
                })
              }
            />
            <RowToggle
              label="Sync Failure / Conflict Alerts"
              value={settings.notificationPrefs.syncAlerts}
              onChange={(v) =>
                updateSettings({ notificationPrefs: { ...settings.notificationPrefs, syncAlerts: v } })
              }
            />
          </>
        ) : null}
      </BrandCard>

      <NavRow
        icon={<Fingerprint size={18} color={palette.accentViolet} />}
        title="Biometric Unlock"
        subtitle={settings.biometricEnabled ? 'Enabled (Hardware-Gated Key Wrap)' : 'Disabled'}
        onPress={() => router.push('/settings/biometrics')}
      />
      <NavRow
        icon={<ShieldCheck size={18} color={palette.primary} />}
        title="Two-Factor Authentication (2FA)"
        subtitle={
          user?.twoFactorEnabled
            ? 'Enabled (Authenticator TOTP + Recovery Codes)'
            : 'Not Configured — Enroll Authenticator App'
        }
        onPress={() => router.push('/settings/two-factor')}
      />
      <NavRow
        icon={<Download size={18} color={palette.primary} />}
        title="Encrypted Backup & Restore"
        subtitle="Export or import .vaultify.json backups locally"
        onPress={() => router.push('/settings/backup')}
      />
      <NavRow
        icon={<User size={18} color="#38BDF8" />}
        title="Account & Change Master Password"
        subtitle="Profile info, password rotation, and sign out"
        onPress={() => router.push('/settings/account')}
      />

      <View style={{ marginTop: 10 }}>
        <BrandButton
          title="Lock Vault Now"
          variant="secondary"
          icon={<Lock size={16} color={palette.warning} />}
          onPress={() => lockVault('manual')}
        />
      </View>
    </ScreenShell>
  );
}

function RowToggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const palette = useThemePalette();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 }}>
      <Text style={{ color: palette.text, fontSize: 13 }}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ true: palette.primary }}
      />
    </View>
  );
}

function NavRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const palette = useThemePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${subtitle}`}
      style={{
        minHeight: 60,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: palette.surface,
        borderColor: palette.cardBorder,
        borderWidth: 1,
        borderRadius: 14,
        padding: 14,
        marginBottom: 10,
      }}
    >
      {icon}
      <View style={{ flex: 1 }}>
        <Text style={{ color: palette.text, fontWeight: '700', fontSize: 14 }}>{title}</Text>
        <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>{subtitle}</Text>
      </View>
      <ChevronRight size={18} color={palette.textMuted} />
    </Pressable>
  );
}

