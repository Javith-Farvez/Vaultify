import React, { useEffect, useState } from 'react';
import { Shield, Smartphone, Activity, User, Trash2, CheckCircle2, KeyRound, Copy, Check, AlertTriangle, ShieldCheck } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/Card';
import { Loading } from '../components/ui/Loading';
import { api } from '../services/api';
import { useAuthStore } from '../store/useAuthStore';
import { SessionItem, SecurityEventItem } from '../types';
import { toast } from '../store/useToastStore';

export const SettingsPage: React.FC = () => {
  const { user, initAuth } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'profile' | '2fa' | 'sessions' | 'events'>('profile');

  // Profile Form
  const [name, setName] = useState(user?.name || '');
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

  // 2FA Management State
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(!!user?.twoFactorEnabled);
  const [isSettingUp2FA, setIsSettingUp2FA] = useState(false);
  const [totpSetupData, setTotpSetupData] = useState<{ secret: string; otpAuthUrl: string; recoveryCodes: string[] } | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [isVerifying2FA, setIsVerifying2FA] = useState(false);
  const [isDisabling2FA, setIsDisabling2FA] = useState(false);
  const [hasCopiedSecret, setHasCopiedSecret] = useState(false);
  const [hasCopiedCodes, setHasCopiedCodes] = useState(false);

  // Sessions
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);

  // Events
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);

  useEffect(() => {
    if (user?.name) {
      setName(user.name);
    }
    setTwoFactorEnabled(!!user?.twoFactorEnabled);
  }, [user]);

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
    if (activeTab === 'sessions') {
      loadSessions();
    } else if (activeTab === 'events') {
      loadEvents();
    }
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
      toast.info('2FA Setup Initialized', 'Scan the secret into your authenticator app and save your recovery codes.');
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
      await initAuth();
      toast.success('2FA Disabled', 'Two-Factor Authentication has been turned off.');
    } catch (err: any) {
      toast.error('Deactivation Failed', err.message);
    } finally {
      setIsDisabling2FA(false);
    }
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
      toast.success('Copied', 'All 8 recovery codes copied to clipboard.');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Shield className="w-6 h-6 text-cyan-400" />
          Account &amp; Security Settings
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Manage your account profile, active browser sessions, and security audit log.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-vault-800 gap-4 text-xs font-medium">
        {[
          { id: 'profile', label: 'Account Profile', icon: <User className="w-4 h-4" /> },
          { id: '2fa', label: 'Two-Factor Auth (TOTP)', icon: <KeyRound className="w-4 h-4" /> },
          { id: 'sessions', label: 'Active Sessions', icon: <Smartphone className="w-4 h-4" /> },
          { id: 'events', label: 'Security Audit Log', icon: <Activity className="w-4 h-4" /> },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex items-center gap-2 py-3 px-1 border-b-2 transition-all ${activeTab === tab.id
                ? 'border-cyan-400 text-cyan-300 font-semibold'
                : 'border-transparent text-slate-400 hover:text-white'
              }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Profile Tab */}
      {activeTab === 'profile' && (
        <Card variant="default">
          <CardHeader>
            <CardTitle>Account Details</CardTitle>
            <CardDescription>
              Your name and verified email address associated with your encrypted vault.
            </CardDescription>
          </CardHeader>
          <CardContent>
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
          </CardContent>
        </Card>
      )}

      {/* Two-Factor Authentication Tab */}
      {activeTab === '2fa' && (
        <div className="space-y-6">
          <Card variant="default">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-cyan-400" />
                    Two-Factor Authentication (RFC 6238 TOTP)
                  </CardTitle>
                  <CardDescription>
                    Enforce a second authentication factor using an authenticator app (Google Authenticator, Authy, 1Password).
                  </CardDescription>
                </div>
                <div>
                  {twoFactorEnabled ? (
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" /> Active
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" /> Inactive
                    </span>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              {twoFactorEnabled ? (
                <div className="space-y-6">
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 space-y-1">
                    <p className="font-semibold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      Two-Factor Protection is Currently Enabled
                    </p>
                    <p className="text-slate-300">
                      Your master password and a 6-digit TOTP code (or emergency recovery code) are required to complete authentication challenges.
                    </p>
                  </div>

                  {/* Disable 2FA Section */}
                  <form onSubmit={handleDisable2FA} className="max-w-md space-y-3 pt-4 border-t border-vault-800">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                      Disable Two-Factor Authentication
                    </h3>
                    <p className="text-xs text-slate-400">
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
                <div className="space-y-6 animate-in fade-in duration-300">
                  <div className="p-4 rounded-xl bg-cyan-500/10 border border-cyan-500/20 space-y-3">
                    <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                      Step 1: Add Secret to Your Authenticator App
                    </h3>
                    <p className="text-xs text-slate-300">
                      Enter the key below manually into Google Authenticator, Authy, Bitwarden, or your preferred authenticator app:
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="px-3 py-2 rounded-lg bg-vault-950 border border-vault-800 font-mono text-cyan-400 text-sm tracking-wider flex-1 select-all break-all">
                        {totpSetupData.secret}
                      </code>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => copyToClipboard(totpSetupData.secret, 'secret')}
                        leftIcon={hasCopiedSecret ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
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
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => copyToClipboard(totpSetupData.recoveryCodes.join('\n'), 'codes')}
                        leftIcon={hasCopiedCodes ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      >
                        {hasCopiedCodes ? 'Copied Codes' : 'Copy All'}
                      </Button>
                    </div>
                    <p className="text-xs text-slate-300">
                      If you lose access to your authenticator app, these single-use recovery codes are the only way to access your account:
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {totpSetupData.recoveryCodes.map((code, idx) => (
                        <div
                          key={idx}
                          className="px-2.5 py-1.5 rounded-lg bg-vault-950 border border-vault-800 font-mono text-xs text-center text-amber-300 select-all"
                        >
                          {code}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Verification Form */}
                  <form onSubmit={handleEnable2FA} className="space-y-4 max-w-md pt-2">
                    <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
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
                  <p className="text-xs text-slate-300 leading-relaxed">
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
            </CardContent>
          </Card>
        </div>
      )}

      {/* Sessions Tab */}
      {activeTab === 'sessions' && (
        <Card variant="default">
          <CardHeader>
            <CardTitle>Active Devices &amp; Sessions</CardTitle>
            <CardDescription>
              All active authenticated sessions across your devices. Tokens are hashed in the database.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {isLoadingSessions ? (
              <Loading size="md" label="Loading active sessions..." />
            ) : sessions.length === 0 ? (
              <p className="text-xs text-slate-400">No active sessions found.</p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  className="p-3.5 rounded-xl bg-vault-950 border border-vault-800 flex items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span className="text-xs font-semibold text-white truncate">
                        {s.userAgent || 'Unknown Device Browser'}
                      </span>
                      {s.isCurrent && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-medium">
                          <CheckCircle2 className="w-3 h-3" /> This Device
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono flex items-center gap-3">
                      <span>IP: {s.ipAddress || '127.0.0.1'}</span>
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
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Events Tab */}
      {activeTab === 'events' && (
        <Card variant="default">
          <CardHeader>
            <CardTitle>Security Audit Log</CardTitle>
            <CardDescription>
              Cryptographically verified history of authentication attempts and vault modifications.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isLoadingEvents ? (
              <Loading size="md" label="Loading security audit records..." />
            ) : events.length === 0 ? (
              <p className="text-xs text-slate-400">No security events recorded.</p>
            ) : (
              <div className="space-y-2">
                {events.map((ev, index) => (
                  <div
                    key={index}
                    className="p-3 rounded-lg bg-vault-950 border border-vault-800 flex items-center justify-between text-xs"
                  >
                    <div className="space-y-0.5">
                      <span className="font-semibold text-cyan-300 font-mono">
                        {ev.eventType}
                      </span>
                      {ev.metadata ? (
                        <p className="text-[11px] text-slate-400 font-mono">
                          {typeof ev.metadata === 'object'
                            ? JSON.stringify(ev.metadata)
                            : String(ev.metadata)}
                        </p>
                      ) : null}
                    </div>
                    <span className="text-[11px] text-slate-500 font-mono shrink-0">
                      {new Date(ev.timestamp).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
};
