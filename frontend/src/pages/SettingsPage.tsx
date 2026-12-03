import React, { useEffect, useState } from 'react';
import {
  Shield,
  Smartphone,
  Activity,
  User,
  Trash2,
  CheckCircle2,
  KeyRound,
  Copy,
  Check,
  AlertTriangle,
  ShieldCheck,
  Palette,
  Lock,
  Moon,
  Sun,
  Clock,
  EyeOff,
  Download,
  RefreshCw,
  LogOut,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Loading } from '../components/ui/Loading';
import { BackupModal } from '../components/vault/BackupModal';
import { api } from '../services/api';
import { useAuthStore } from '../store/useAuthStore';
import { useNotificationStore, NotificationPreferences } from '../store/useNotificationStore';
import { useAutoLock, AUTO_LOCK_OPTIONS, AutoLockMinutes } from '../hooks/useAutoLock';
import { SessionItem, SecurityEventItem } from '../types';
import { toast } from '../store/useToastStore';

type SettingsTab = 'profile' | 'security' | 'appearance' | 'privacy' | 'sessions' | 'events';

export const SettingsPage: React.FC = () => {
  const { user, initAuth, isVaultUnlocked } = useAuthStore();
  const {
    addNotification,
    preferences: notificationPrefs,
    setPreferences: setNotificationPrefs,
  } = useNotificationStore();
  const {
    timeoutMinutes: autoLockMinutes,
    setTimeoutMinutes,
    formattedCountdown,
    lockNow,
  } = useAutoLock();
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile');

  // Profile Form
  const [name, setName] = useState(user?.name || '');
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

  // 2FA Management State
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(!!user?.twoFactorEnabled);
  const [isSettingUp2FA, setIsSettingUp2FA] = useState(false);
  const [totpSetupData, setTotpSetupData] = useState<{
    secret: string;
    otpAuthUrl: string;
    qrCodeDataUrl?: string;
    recoveryCodes: string[];
  } | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [regenCode, setRegenCode] = useState('');
  const [regeneratedCodes, setRegeneratedCodes] = useState<string[] | null>(null);
  const [isVerifying2FA, setIsVerifying2FA] = useState(false);
  const [isDisabling2FA, setIsDisabling2FA] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [hasCopiedSecret, setHasCopiedSecret] = useState(false);
  const [hasCopiedCodes, setHasCopiedCodes] = useState(false);

  // Appearance
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    return (localStorage.getItem('vaultify_theme') as 'dark' | 'light') || 'dark';
  });

  // Sessions & Events
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [isRevokingAll, setIsRevokingAll] = useState(false);
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [eventFilter, setEventFilter] = useState<'all' | 'auth' | '2fa' | 'session' | 'vault'>('all');
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);

  useEffect(() => {
    if (user?.name) setName(user.name);
    setTwoFactorEnabled(!!user?.twoFactorEnabled);
  }, [user]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('vaultify_theme', theme);
  }, [theme]);

  const handleAutoLockChange = (minutes: AutoLockMinutes) => {
    setTimeoutMinutes(minutes);
    addNotification({
      type: 'security_settings_changed',
      title: 'Auto-Lock Timeout Updated',
      message: `Vault auto-lock timeout set to ${minutes} minute(s).`,
      severity: 'info',
    });
    toast.success(
      'Auto-Lock Updated',
      `Vault will automatically lock after ${minutes} minute${minutes > 1 ? 's' : ''} of inactivity.`
    );
  };

  const loadSessions = async () => {
    setIsLoadingSessions(true);
    try {
      const res = await api.security.getSessions();
      setSessions(res.data || []);
    } catch (err: any) {
      toast.error('Failed to load sessions', err.message);
    } finally {
      setIsLoadingSessions(false);
    }
  };

  const loadEvents = async () => {
    setIsLoadingEvents(true);
    try {
      const res = await api.security.getEvents();
      setEvents(res.data || []);
    } catch (err: any) {
      toast.error('Failed to load audit logs', err.message);
    } finally {
      setIsLoadingEvents(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'sessions') loadSessions();
    else if (activeTab === 'events') loadEvents();
  }, [activeTab]);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsUpdatingProfile(true);
    try {
      await api.user.updateProfile(name.trim());
      await initAuth();
      toast.success('Profile Updated', 'Name updated successfully.');
    } catch (err: any) {
      toast.error('Update Failed', err.message);
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await api.security.revokeSession(sessionId);
      setSessions(sessions.filter((s) => s.id !== sessionId));
      toast.success('Session Revoked', 'Device session terminated immediately.');
    } catch (err: any) {
      toast.error('Revocation Failed', err.message);
    }
  };

  const handleInitiate2FASetup = async () => {
    setIsSettingUp2FA(true);
    try {
      const res = await api.auth.twoFactor.setup();
      setTotpSetupData(res.data || null);
      toast.info('2FA Setup Initialized', 'Add the secret to your authenticator app and save your recovery codes.');
    } catch (err: any) {
      toast.error('2FA Setup Failed', err.message);
    } finally {
      setIsSettingUp2FA(false);
    }
  };

  const handleEnable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode.trim()) return;
    setIsVerifying2FA(true);
    try {
      await api.auth.twoFactor.enable(verifyCode.trim());
      setTwoFactorEnabled(true);
      setTotpSetupData(null);
      setVerifyCode('');
      await initAuth();
      toast.success('2FA Activated', 'Two-Factor Authentication is now active on your account.');
    } catch (err: any) {
      toast.error('Activation Failed', err.message);
    } finally {
      setIsVerifying2FA(false);
    }
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disableCode.trim()) return;
    setIsDisabling2FA(true);
    try {
      await api.auth.twoFactor.disable(disableCode.trim());
      setTwoFactorEnabled(false);
      setDisableCode('');
      setRegeneratedCodes(null);
      await initAuth();
      addNotification({
        type: 'two_factor_disabled',
        title: 'Two-Factor Authentication Disabled',
        message: '2FA protection was disabled on your account.',
        severity: 'warning',
      });
      toast.success('2FA Disabled', 'Two-Factor Authentication has been turned off.');
    } catch (err: any) {
      toast.error('Deactivation Failed', err.message);
    } finally {
      setIsDisabling2FA(false);
    }
  };

  const handleRegenerateRecoveryCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regenCode.trim()) return;
    setIsRegenerating(true);
    try {
      const res = await api.auth.twoFactor.regenerateRecovery(regenCode.trim());
      setRegeneratedCodes(res.data?.recoveryCodes || []);
      setRegenCode('');
      addNotification({
        type: 'security_settings_changed',
        title: 'Recovery Codes Regenerated',
        message: '10 new single-use recovery codes were generated. Previous codes are invalidated.',
        severity: 'info',
      });
      toast.success('Recovery Codes Regenerated', 'Save these 10 new single-use codes securely.');
    } catch (err: any) {
      toast.error('Regeneration Failed', err.message);
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleRevokeAllOther = async () => {
    setIsRevokingAll(true);
    try {
      const res = await api.security.revokeAllOtherSessions();
      setSessions((prev) => prev.filter((s) => s.isCurrent));
      toast.success('Sessions Revoked', res.data?.message || 'All other sessions terminated.');
    } catch (err: any) {
      toast.error('Revocation Failed', err.message);
    } finally {
      setIsRevokingAll(false);
    }
  };

  const downloadRecoveryCodes = (codes: string[]) => {
    const content = [
      'VAULTIFY — EMERGENCY RECOVERY CODES',
      `Account: ${user?.email || 'Unknown'}`,
      `Generated: ${new Date().toISOString()}`,
      '',
      'Each code can be used ONCE if you lose access to your authenticator app.',
      'Note: Recovery codes restore account access, not a forgotten Master Password.',
      '',
      ...codes.map((c, idx) => `${idx + 1}. ${c}`),
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vaultify-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyToClipboard = (text: string, type: 'secret' | 'codes') => {
    navigator.clipboard.writeText(text);
    if (type === 'secret') {
      setHasCopiedSecret(true);
      setTimeout(() => setHasCopiedSecret(false), 2000);
      toast.success('Copied', 'TOTP Secret copied to clipboard.');
    } else {
      setHasCopiedCodes(true);
      setTimeout(() => setHasCopiedCodes(false), 2000);
      toast.success('Copied', 'All recovery codes copied to clipboard.');
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'profile', label: 'Profile', icon: <User className="w-4 h-4" /> },
    { id: 'security', label: 'Security', icon: <KeyRound className="w-4 h-4" /> },
    { id: 'appearance', label: 'Appearance', icon: <Palette className="w-4 h-4" /> },
    { id: 'privacy', label: 'Privacy', icon: <EyeOff className="w-4 h-4" /> },
    { id: 'sessions', label: 'Sessions', icon: <Smartphone className="w-4 h-4" /> },
    { id: 'events', label: 'Audit Log', icon: <Activity className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-xl font-display font-bold text-brand-text flex items-center gap-2">
          <Shield className="w-5 h-5 text-brand-accent" />
          Account &amp; Security Settings
        </h1>
        <p className="text-sm text-brand-muted mt-0.5">
          Manage your profile, 2FA, auto-lock, appearance, and security audit log.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-brand-border gap-4 text-xs font-medium overflow-x-auto scrollbar-none">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 py-3 px-1 border-b-2 whitespace-nowrap transition-all ${
              activeTab === tab.id
                ? 'border-brand-accent text-brand-accent font-semibold'
                : 'border-transparent text-brand-muted hover:text-brand-text'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Profile Tab */}
      {activeTab === 'profile' && (
        <div className="p-6 rounded-2xl bg-brand-card border border-brand-border space-y-5">
          <div>
            <h2 className="font-display font-semibold text-brand-text">Account Details</h2>
            <p className="text-xs text-brand-muted mt-0.5">
              Your name and verified email address associated with your encrypted vault.
            </p>
          </div>
          <form onSubmit={handleUpdateProfile} className="space-y-4 max-w-md">
            <Input
              label="Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              label="Email Address (Zero-Knowledge Identity)"
              value={user?.email || ''}
              readOnly
              disabled
              helperText="Email cannot be changed after cryptographic salt derivation."
            />
            <div className="pt-2">
              <Button type="submit" variant="primary" size="sm" isLoading={isUpdatingProfile}>
                Save Profile Changes
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Security Tab (2FA + Auto-Lock) */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          {/* Auto-Lock Timeout Card */}
          <div className="p-6 rounded-2xl bg-brand-card border border-brand-border space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-display font-semibold text-brand-text flex items-center gap-2">
                  <Clock className="w-4 h-4 text-brand-accent" />
                  Vault Auto-Lock Timeout
                </h2>
                <p className="text-xs text-brand-muted mt-0.5">
                  Automatically clears decrypted vault data and key references after inactivity.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isVaultUnlocked && (
                  <span className="px-2.5 py-1 rounded-full text-xs font-mono font-semibold bg-brand-surface text-brand-muted border border-brand-border">
                    Locks in {formattedCountdown}
                  </span>
                )}
                {isVaultUnlocked && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => lockNow('manual')}
                    leftIcon={<Lock className="w-3.5 h-3.5" />}
                  >
                    Lock Now
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {AUTO_LOCK_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => handleAutoLockChange(mins)}
                  className={`px-4 py-2 rounded-xl text-xs font-medium border transition-all ${
                    autoLockMinutes === mins
                      ? 'bg-brand-accent text-brand-bg border-brand-accent font-semibold shadow-glow-brand'
                      : 'bg-brand-surface border-brand-border text-brand-muted hover:border-brand-accent/40 hover:text-brand-text'
                  }`}
                >
                  {mins} {mins === 1 ? 'Minute' : 'Minutes'}
                </button>
              ))}
            </div>
          </div>

          {/* 2FA Card */}
          <div className="p-6 rounded-2xl bg-brand-card border border-brand-border space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display font-semibold text-brand-text flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-brand-accent" />
                  Two-Factor Authentication (RFC 6238 TOTP)
                </h2>
                <p className="text-xs text-brand-muted mt-0.5">
                  Enforce a second authentication factor using an authenticator app.
                </p>
              </div>
              {twoFactorEnabled ? (
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-brand-accent/15 text-brand-accent border border-brand-accent/30 flex items-center gap-1.5 shrink-0">
                  <ShieldCheck className="w-3.5 h-3.5" /> Active
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center gap-1.5 shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5" /> Inactive
                </span>
              )}
            </div>

            {twoFactorEnabled ? (
              <div className="space-y-6">
                <div className="p-4 rounded-xl bg-brand-accent/10 border border-brand-accent/20 text-xs text-brand-accentLight space-y-1">
                  <p className="font-semibold flex items-center gap-1.5 text-brand-accent">
                    <ShieldCheck className="w-4 h-4" />
                    Two-Factor Protection is Currently Enabled
                  </p>
                  <p className="text-brand-muted">
                    Your master password and a 6-digit TOTP code (or emergency recovery code) are required to complete authentication challenges.
                  </p>
                </div>

                {/* Regenerate Recovery Codes */}
                <form onSubmit={handleRegenerateRecoveryCodes} className="max-w-md space-y-3 pt-4 border-t border-brand-border">
                  <h3 className="text-xs font-bold text-brand-text uppercase tracking-wider">
                    Regenerate Recovery Codes
                  </h3>
                  <p className="text-xs text-brand-muted">
                    Reauthenticate with a current 6-digit TOTP code to generate 10 new single-use recovery codes and invalidate all previous codes.
                  </p>
                  <Input
                    label="Current 6-Digit TOTP Code"
                    placeholder="e.g. 123456"
                    value={regenCode}
                    onChange={(e) => setRegenCode(e.target.value)}
                    maxLength={6}
                    required
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    isLoading={isRegenerating}
                    disabled={regenCode.trim().length !== 6}
                    leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
                  >
                    Regenerate 10 Recovery Codes
                  </Button>
                </form>

                {regeneratedCodes && (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-300 uppercase">
                        New Recovery Codes (Displayed Once)
                      </span>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => copyToClipboard(regeneratedCodes.join('\n'), 'codes')}
                          leftIcon={<Copy className="w-3.5 h-3.5" />}
                        >
                          Copy
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => downloadRecoveryCodes(regeneratedCodes)}
                          leftIcon={<Download className="w-3.5 h-3.5" />}
                        >
                          Download
                        </Button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {regeneratedCodes.map((code, idx) => (
                        <div
                          key={idx}
                          className="px-2 py-1.5 rounded-lg bg-brand-surface border border-brand-border font-mono text-[11px] text-center text-amber-300 select-all"
                        >
                          {code}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <form onSubmit={handleDisable2FA} className="max-w-md space-y-3 pt-4 border-t border-brand-border">
                  <h3 className="text-xs font-bold text-brand-text uppercase tracking-wider">
                    Disable Two-Factor Authentication
                  </h3>
                  <p className="text-xs text-brand-muted">
                    To disable 2FA, enter a current 6-digit code or an unused recovery code.
                  </p>
                  <Input
                    label="Verification Code"
                    placeholder="e.g. 123456 or ABCD-1234"
                    value={disableCode}
                    onChange={(e) => setDisableCode(e.target.value)}
                    required
                  />
                  <Button
                    type="submit"
                    variant="danger"
                    size="sm"
                    isLoading={isDisabling2FA}
                    disabled={!disableCode.trim()}
                  >
                    Disable 2FA Protection
                  </Button>
                </form>
              </div>
            ) : totpSetupData ? (
              <div className="space-y-6">
                <div className="p-4 rounded-xl bg-brand-accent/10 border border-brand-accent/20 space-y-3">
                  <h3 className="text-xs font-bold text-brand-accent uppercase tracking-wider">
                    Step 1: Scan QR Code or Add Secret to Your Authenticator App
                  </h3>
                  <p className="text-xs text-brand-muted">
                    Scan the QR code below with Google Authenticator, Microsoft Authenticator, or Authy, or enter the manual key:
                  </p>
                  {totpSetupData.qrCodeDataUrl && (
                    <div className="flex justify-center py-2">
                      <img
                        src={totpSetupData.qrCodeDataUrl}
                        alt="TOTP QR Code"
                        className="w-44 h-44 rounded-xl border border-brand-border bg-white p-2"
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <code className="px-3 py-2 rounded-lg bg-brand-surface border border-brand-border font-mono text-brand-accent text-sm tracking-wider flex-1 select-all break-all">
                      {totpSetupData.secret}
                    </code>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => copyToClipboard(totpSetupData.secret, 'secret')}
                      leftIcon={hasCopiedSecret ? <Check className="w-3.5 h-3.5 text-brand-accent" /> : <Copy className="w-3.5 h-3.5" />}
                    >
                      {hasCopiedSecret ? 'Copied' : 'Copy'}
                    </Button>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-400" /> Step 2: Save Emergency Recovery Codes
                    </h3>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => copyToClipboard(totpSetupData.recoveryCodes.join('\n'), 'codes')}
                        leftIcon={hasCopiedCodes ? <Check className="w-3.5 h-3.5 text-brand-accent" /> : <Copy className="w-3.5 h-3.5" />}
                      >
                        {hasCopiedCodes ? 'Copied Codes' : 'Copy All'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => downloadRecoveryCodes(totpSetupData.recoveryCodes)}
                        leftIcon={<Download className="w-3.5 h-3.5" />}
                      >
                        Download
                      </Button>
                    </div>
                  </div>
                  <p className="text-xs text-brand-muted">
                    If you lose access to your authenticator app, these single-use recovery codes are the only way to access your account:
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {totpSetupData.recoveryCodes.map((code, idx) => (
                      <div
                        key={idx}
                        className="px-2.5 py-1.5 rounded-lg bg-brand-surface border border-brand-border font-mono text-xs text-center text-amber-300 select-all"
                      >
                        {code}
                      </div>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleEnable2FA} className="space-y-4 max-w-md pt-2">
                  <h3 className="text-xs font-bold text-brand-text uppercase tracking-wider">
                    Step 3: Verify &amp; Activate
                  </h3>
                  <Input
                    label="6-Digit Verification Code"
                    placeholder="e.g. 123456"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    maxLength={6}
                    required
                    autoFocus
                    helperText="Enter the dynamic 6-digit code currently generated by your app."
                  />
                  <div className="flex items-center gap-3">
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      isLoading={isVerifying2FA}
                      disabled={verifyCode.length !== 6}
                    >
                      Activate Two-Factor Authentication
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      onClick={() => {
                        setTotpSetupData(null);
                        setVerifyCode('');
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="space-y-4 max-w-lg">
                <p className="text-xs text-brand-muted leading-relaxed">
                  Two-Factor Authentication adds an extra layer of protection to your account. In addition to your master password proof, you will be required to submit a 6-digit time-based code generated by your authenticator app whenever you log in.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={handleInitiate2FASetup}
                  isLoading={isSettingUp2FA}
                  leftIcon={<KeyRound className="w-4 h-4" />}
                >
                  Set Up Two-Factor Authentication
                </Button>
              </div>
            )}
          </div>

          {/* Notification Preferences Card */}
          <div className="p-6 rounded-2xl bg-brand-card border border-brand-border space-y-4">
            <div>
              <h2 className="font-display font-semibold text-brand-text flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-brand-accent" />
                Security Notification Preferences
              </h2>
              <p className="text-xs text-brand-muted mt-0.5">
                Choose which security events trigger in-app alerts. Notifications never include passwords or secret material.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {(
                [
                  ['newLogin', 'New Account Logins'],
                  ['newSession', 'New Device Sessions'],
                  ['twoFactorChanges', '2FA Configuration Changes'],
                  ['sharingEvents', 'Password Sharing Events'],
                  ['emergencyRequests', 'Emergency Access Requests'],
                  ['syncFailures', 'Vault Synchronization Failures'],
                  ['weakPasswords', 'Weak / Reused / Breached Alerts'],
                ] as Array<[keyof NotificationPreferences, string]>
              ).map(([prefKey, label]) => (
                <label
                  key={prefKey}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-brand-surface border border-brand-border cursor-pointer hover:border-brand-accent/40 text-xs"
                >
                  <span className="text-brand-text font-medium">{label}</span>
                  <input
                    type="checkbox"
                    checked={notificationPrefs[prefKey]}
                    onChange={async (e) => {
                      const next = { ...notificationPrefs, [prefKey]: e.target.checked };
                      setNotificationPrefs({ [prefKey]: e.target.checked });
                      try {
                        await api.user.updateNotificationPreferences(next);
                        toast.success('Preferences Saved', `${label} notifications ${e.target.checked ? 'enabled' : 'disabled'}.`);
                      } catch (err: any) {
                        toast.error('Save Failed', err.message);
                      }
                    }}
                    className="w-4 h-4 accent-[#43D17D] rounded"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Appearance Tab */}
      {activeTab === 'appearance' && (
        <div className="p-6 rounded-2xl bg-brand-card border border-brand-border space-y-5">
          <div>
            <h2 className="font-display font-semibold text-brand-text">Theme &amp; Display</h2>
            <p className="text-xs text-brand-muted mt-0.5">
              Customize your Vaultify interface appearance.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4 max-w-lg">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`p-4 rounded-xl border text-left transition-all flex items-center gap-3 ${
                theme === 'dark'
                  ? 'bg-brand-accent/15 border-brand-accent text-brand-text'
                  : 'bg-brand-surface border-brand-border text-brand-muted hover:border-brand-accent/40'
              }`}
            >
              <Moon className={`w-5 h-5 ${theme === 'dark' ? 'text-brand-accent' : 'text-brand-muted'}`} />
              <div>
                <div className="text-sm font-semibold">Cyber Dark (Default)</div>
                <div className="text-xs text-brand-muted">Deep emerald &amp; obsidian</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`p-4 rounded-xl border text-left transition-all flex items-center gap-3 ${
                theme === 'light'
                  ? 'bg-brand-accent/15 border-brand-accent text-brand-text'
                  : 'bg-brand-surface border-brand-border text-brand-muted hover:border-brand-accent/40'
              }`}
            >
              <Sun className={`w-5 h-5 ${theme === 'light' ? 'text-brand-accent' : 'text-brand-muted'}`} />
              <div>
                <div className="text-sm font-semibold">Light Mode</div>
                <div className="text-xs text-brand-muted">High-contrast daylight</div>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Privacy Tab */}
      {activeTab === 'privacy' && (
        <div className="p-6 rounded-2xl bg-brand-card border border-brand-border space-y-5">
          <div>
            <h2 className="font-display font-semibold text-brand-text flex items-center gap-2">
              <Lock className="w-4 h-4 text-brand-accent" />
              Zero-Knowledge Privacy Guarantee
            </h2>
            <p className="text-xs text-brand-muted mt-0.5">
              How Vaultify handles your cryptographic keys and encrypted vault data.
            </p>
          </div>
          <div className="space-y-3 text-xs text-brand-muted leading-relaxed">
            <div className="p-4 rounded-xl bg-brand-surface border border-brand-border">
              <div className="font-semibold text-brand-text mb-1">1. Local Key Derivation</div>
              Your Master Password never leaves your browser. Encryption keys are derived locally using PBKDF2-HMAC-SHA-256 (600,000 iterations) and stored only in volatile memory as non-extractable WebCrypto <code className="text-brand-accent">CryptoKey</code> objects.
            </div>
            <div className="p-4 rounded-xl bg-brand-surface border border-brand-border">
              <div className="font-semibold text-brand-text mb-1">2. Client-Side AES-256-GCM</div>
              All passwords, notes, cards, and identities are encrypted locally with AES-256-GCM before being transmitted to the server. Our database only stores opaque ciphertext blobs.
            </div>
            <div className="p-4 rounded-xl bg-brand-surface border border-brand-border">
              <div className="font-semibold text-brand-text mb-1">3. Zero-Persistence Memory</div>
              Decrypted vault items and encryption keys are never written to <code className="text-brand-accent">localStorage</code>, <code className="text-brand-accent">sessionStorage</code>, or cookies. Locking the vault immediately scrubs keys from memory.
            </div>
          </div>

          <div className="pt-4 border-t border-brand-border flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-brand-text">Encrypted Backup &amp; Portability</div>
              <p className="text-xs text-brand-muted mt-0.5">
                {isVaultUnlocked
                  ? 'Export your vault as an AES-256-GCM encrypted backup or import items from a backup/CSV file.'
                  : 'Unlock your vault to export or import encrypted backups.'}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={!isVaultUnlocked}
              onClick={() => setIsBackupModalOpen(true)}
              leftIcon={<Download className="w-4 h-4" />}
            >
              Export / Import Backup
            </Button>
          </div>
        </div>
      )}

      {/* Sessions Tab */}
      {activeTab === 'sessions' && (
        <div className="p-6 rounded-2xl bg-brand-card border border-brand-border space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-brand-text">Active Devices &amp; Sessions</h2>
              <p className="text-xs text-brand-muted mt-0.5">
                All active authenticated sessions across your devices. Tokens are hashed in the database.
              </p>
            </div>
            {sessions.some((s) => !s.isCurrent) && (
              <Button
                variant="danger"
                size="sm"
                onClick={handleRevokeAllOther}
                isLoading={isRevokingAll}
                leftIcon={<LogOut className="w-3.5 h-3.5" />}
              >
                Revoke All Other Sessions
              </Button>
            )}
          </div>
          {isLoadingSessions ? (
            <Loading size="md" label="Loading active sessions..." />
          ) : sessions.length === 0 ? (
            <p className="text-xs text-brand-muted">No active sessions found.</p>
          ) : (
            <div className="space-y-3">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="p-3.5 rounded-xl bg-brand-surface border border-brand-border flex items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-brand-accent shrink-0" />
                      <span className="text-xs font-semibold text-brand-text truncate">
                        {s.userAgent || 'Unknown Device Browser'}
                      </span>
                      {s.isCurrent && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-accent/15 text-brand-accent border border-brand-accent/30 flex items-center gap-1 font-medium">
                          <CheckCircle2 className="w-3 h-3" /> This Device
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-brand-muted font-mono flex flex-wrap items-center gap-2">
                      <span>IP: {s.ipAddress || '127.0.0.1'}</span>
                      <span>•</span>
                      <span>Login: {new Date(s.createdAt).toLocaleDateString()}</span>
                      {s.lastActiveAt && (
                        <>
                          <span>•</span>
                          <span>Last active: {new Date(s.lastActiveAt).toLocaleTimeString()}</span>
                        </>
                      )}
                      <span>•</span>
                      <span>Expires: {new Date(s.expiresAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                  {!s.isCurrent && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => handleRevokeSession(s.id)}
                      leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Events Tab */}
      {activeTab === 'events' && (
        <div className="p-6 rounded-2xl bg-brand-card border border-brand-border space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-semibold text-brand-text">Security Audit Log</h2>
              <p className="text-xs text-brand-muted mt-0.5">
                Cryptographically verified history of authentication attempts and vault modifications.
              </p>
            </div>
            <div className="flex gap-1.5">
              {(['all', 'auth', '2fa', 'session', 'vault'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setEventFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium uppercase transition-colors ${
                    eventFilter === f
                      ? 'bg-brand-accent text-brand-bg'
                      : 'bg-brand-surface text-brand-muted hover:text-brand-text'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          {isLoadingEvents ? (
            <Loading size="md" label="Loading security audit records..." />
          ) : events.length === 0 ? (
            <p className="text-xs text-brand-muted">No security events recorded.</p>
          ) : (
            <div className="space-y-2">
              {events
                .filter((ev) => {
                  if (eventFilter === 'all') return true;
                  const t = ev.eventType.toUpperCase();
                  if (eventFilter === 'auth') return t.startsWith('AUTH_') || t === 'USER_REGISTERED';
                  if (eventFilter === '2fa') return t.includes('TWO_FACTOR') || t.includes('RECOVERY');
                  if (eventFilter === 'session') return t.includes('SESSION');
                  if (eventFilter === 'vault') return t.includes('VAULT');
                  return true;
                })
                .map((ev, index) => (
                <div
                  key={ev.id || index}
                  className="p-3 rounded-xl bg-brand-surface border border-brand-border flex items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <span className="font-semibold text-brand-accent font-mono">
                      {ev.eventType}
                    </span>
                    {ev.metadata ? (
                      <p className="text-[11px] text-brand-muted font-mono truncate">
                        {typeof ev.metadata === 'object'
                          ? JSON.stringify(ev.metadata)
                          : String(ev.metadata)}
                      </p>
                    ) : null}
                  </div>
                  <span className="text-[11px] text-brand-muted font-mono shrink-0">
                    {new Date(ev.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <BackupModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
      />
    </div>
  );
};
