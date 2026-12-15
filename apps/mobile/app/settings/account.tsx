import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, LogOut, Server, ShieldAlert, ShieldCheck } from 'lucide-react-native';
import { ScreenShell } from '../../src/components/ScreenShell';
import { BrandButton, BrandCard, BrandInput, useThemePalette } from '../../src/components/ui';
import { useAppStore } from '../../src/store/useAppStore';
import { validateApiBaseUrl } from '../../src/lib/network/apiUrl';
import { mobileApi } from '../../src/services/api';

export default function AccountInfoScreen() {
  const palette = useThemePalette();
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const vaultVersion = useAppStore((s) => s.vaultVersion);
  const apiUrl = useAppStore((s) => s.settings.apiUrl);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const syncVault = useAppStore((s) => s.syncVault);
  const changeMasterPassword = useAppStore((s) => s.changeMasterPassword);
  const logout = useAppStore((s) => s.logout);

  const serverBusyRef = useRef(false);
  const rotateBusyRef = useRef(false);
  const [serverDraft, setServerDraft] = useState(apiUrl);
  const [serverBusy, setServerBusy] = useState(false);
  const [serverNotice, setServerNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setServerDraft(apiUrl);
  }, [apiUrl]);

  const handleSaveAndTestServer = async () => {
    if (serverBusyRef.current || serverBusy) return;
    serverBusyRef.current = true;
    setServerNotice(null);
    setServerBusy(true);
    try {
      const normalized = validateApiBaseUrl(serverDraft);
      await updateSettings({ apiUrl: normalized });
      setServerDraft(normalized);
      const health: any = await mobileApi.checkHealth(normalized);
      if (health?.database === 'unavailable') {
        setServerNotice({
          ok: false,
          text: `Connected to API (${normalized}), but PostgreSQL database is offline.`,
        });
      } else {
        setServerNotice({ ok: true, text: `Connected to ${normalized} (database ready)` });
        await syncVault().catch(() => { });
      }
    } catch (err) {
      setServerNotice({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to reach Vaultify server',
      });
    } finally {
      serverBusyRef.current = false;
      setServerBusy(false);
    }
  };

  const handleChangeMasterPassword = async () => {
    if (rotateBusyRef.current || busy) return;
    setMsg(null);
    setError(null);
    if (newPassword.length < 12) {
      setError('New Master Password must be at least 12 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New Master Passwords do not match');
      return;
    }
    rotateBusyRef.current = true;
    setBusy(true);
    try {
      await changeMasterPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMsg('Master Password rotated. Vault re-encrypted and other sessions revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to rotate Master Password');
    } finally {
      rotateBusyRef.current = false;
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
          Account & Recovery
        </Text>
      </View>

      <BrandCard style={{ marginBottom: 16 }}>
        <Text style={{ color: palette.textMuted, fontSize: 12 }}>Signed-In Identity</Text>
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 17, marginTop: 2 }}>
          {user?.name || 'Vaultify User'}
        </Text>
        <Text style={{ color: palette.textMuted, fontSize: 13 }}>{user?.email}</Text>
        <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '700', marginTop: 8 }}>
          2FA: {user?.twoFactorEnabled ? 'Enabled' : 'Not Configured'} • Vault Version v{vaultVersion}
        </Text>
        <View style={{ marginTop: 12 }}>
          <BrandButton
            title={
              user?.twoFactorEnabled
                ? 'Manage Two-Factor Authentication'
                : 'Enable Two-Factor Authentication'
            }
            variant="secondary"
            icon={<ShieldCheck size={16} color={palette.primary} />}
            onPress={() => router.push('/settings/two-factor')}
          />
        </View>
      </BrandCard>

      <BrandCard style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Server size={18} color={palette.primary} />
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>
            Backend Server Endpoint
          </Text>
        </View>
        <BrandInput
          label="Vaultify API Base URL"
          value={serverDraft}
          onChangeText={(v) => {
            setServerDraft(v);
            setServerNotice(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="https://api.example.com/api"
        />
        {serverNotice ? (
          <Text
            style={{
              color: serverNotice.ok ? palette.primary : palette.danger,
              fontSize: 12,
              marginBottom: 10,
            }}
          >
            {serverNotice.text}
          </Text>
        ) : null}
        <BrandButton
          title={serverBusy ? 'Testing Server (up to 35s)...' : 'Save & Test Connection'}
          variant="secondary"
          loading={serverBusy}
          onPress={handleSaveAndTestServer}
        />
      </BrandCard>

      <BrandCard style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
          <ShieldAlert size={18} color={palette.warning} />
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>
            Zero-Knowledge Recovery Policy
          </Text>
        </View>
        <Text style={{ color: palette.textMuted, fontSize: 12, lineHeight: 18 }}>
          Vaultify servers never receive your Master Password or decryption keys. 2FA recovery codes
          can bypass lost authenticator devices, and designated Emergency Contacts in the Web Portal
          can request authorized vault access, but only an Encrypted Backup (.vaultify.json) or your
          Master Password can decrypt your data directly.
        </Text>
      </BrandCard>

      <BrandCard style={{ marginBottom: 16 }}>
        <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15, marginBottom: 12 }}>
          Change Master Password
        </Text>
        <BrandInput
          label="Current Master Password"
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureTextEntry
          autoCapitalize="none"
        />
        <BrandInput
          label="New Master Password (min 12 chars)"
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
          autoCapitalize="none"
        />
        <BrandInput
          label="Confirm New Master Password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
          autoCapitalize="none"
        />

        {msg ? <Text style={{ color: palette.primary, fontSize: 12, marginBottom: 10 }}>{msg}</Text> : null}
        {error ? <Text style={{ color: palette.danger, fontSize: 12, marginBottom: 10 }}>{error}</Text> : null}

        <BrandButton
          title="Rotate Master Password & Re-Encrypt Vault"
          loading={busy}
          onPress={handleChangeMasterPassword}
        />
      </BrandCard>

      <BrandButton
        title="Sign Out & Scrub Device Keys"
        variant="danger"
        icon={<LogOut size={16} color={palette.danger} />}
        onPress={async () => {
          await logout();
          router.replace('/welcome');
        }}
      />
    </ScreenShell>
  );
}

