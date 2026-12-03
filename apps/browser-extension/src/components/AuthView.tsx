import React, { useState } from 'react';
import { Lock, Shield, LogIn, KeyRound, LogOut, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { AuthStatus, ExtensionUser } from '../types/extension';

interface AuthViewProps {
  status: AuthStatus;
  user: ExtensionUser | null;
  onLogin: (email: string, masterPassword: string) => Promise<void>;
  onVerify2FA: (code: string, isRecovery: boolean) => Promise<void>;
  onUnlock: (masterPassword: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenOptions: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  status,
  user,
  onLogin,
  onVerify2FA,
  onUnlock,
  onLogout,
  onOpenOptions,
}) => {
  const [email, setEmail] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [isRecovery, setIsRecovery] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onLogin(email, masterPassword);
      setMasterPassword('');
    } catch (err: any) {
      setError(err.message || 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onVerify2FA(totpCode, isRecovery);
      setTotpCode('');
    } catch (err: any) {
      setError(err.message || 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await onUnlock(masterPassword);
      setMasterPassword('');
    } catch (err: any) {
      setError(err.message || 'Unable to unlock vault');
    } finally {
      setBusy(false);
    }
  };

  if (status === 'requires_2fa') {
    return (
      <form onSubmit={handleSubmit2FA} className="p-4 space-y-4">
        <div className="p-3.5 rounded-xl bg-brand-card border border-brand-border space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-brand-text">
            <KeyRound className="w-4 h-4 text-brand-accent" />
            Two-Factor Verification
          </div>
          <p className="text-xs text-brand-muted">
            Enter your 6-digit authenticator code or switch to a single-use recovery code.
          </p>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-brand-muted mb-1">
            {isRecovery ? 'Emergency Recovery Code' : '6-Digit TOTP Code'}
          </label>
          <input
            type="text"
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value)}
            placeholder={isRecovery ? 'ABCD-EFGH-IJKL-MNOP' : '123456'}
            required
            autoFocus
            className="w-full px-3 py-2.5 rounded-lg bg-brand-surface border border-brand-border text-sm text-brand-text font-mono focus:outline-none focus:border-brand-accent"
          />
        </div>

        <button
          type="button"
          onClick={() => {
            setIsRecovery((r) => !r);
            setTotpCode('');
          }}
          className="text-xs text-brand-accent hover:underline"
        >
          {isRecovery ? 'Use 6-digit authenticator code instead' : 'Use an emergency recovery code'}
        </button>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onLogout}
            className="px-3 py-2.5 rounded-lg bg-brand-card border border-brand-border text-xs text-brand-muted hover:text-brand-text"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex-1 py-2.5 rounded-lg bg-brand-accent hover:bg-brand-accentLight text-brand-bg font-semibold text-xs disabled:opacity-50"
          >
            {busy ? 'Verifying…' : 'Verify & Unlock Vault'}
          </button>
        </div>
      </form>
    );
  }

  if (status === 'locked' && user) {
    return (
      <form onSubmit={handleSubmitUnlock} className="p-4 space-y-4">
        <div className="p-4 rounded-xl bg-brand-card border border-brand-border text-center space-y-2">
          <div className="w-10 h-10 rounded-full bg-brand-surface border border-brand-accent/30 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5 text-brand-accent" />
          </div>
          <div className="text-sm font-semibold text-brand-text">Vault Locked</div>
          <div className="text-xs text-brand-muted truncate">{user.email}</div>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-brand-muted mb-1">
            Master Password
          </label>
          <div className="relative">
            <input
              type={showPw ? 'text' : 'password'}
              value={masterPassword}
              onChange={(e) => setMasterPassword(e.target.value)}
              placeholder="Enter master password to unlock"
              required
              autoFocus
              className="w-full pl-3 pr-9 py-2.5 rounded-lg bg-brand-surface border border-brand-border text-sm text-brand-text focus:outline-none focus:border-brand-accent"
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-brand-muted hover:text-brand-text"
              aria-label={showPw ? 'Hide master password' : 'Show master password'}
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full py-2.5 rounded-lg bg-brand-accent hover:bg-brand-accentLight text-brand-bg font-semibold text-xs disabled:opacity-50"
        >
          {busy ? 'Deriving Key & Decrypting…' : 'Unlock Vault'}
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="w-full py-2 rounded-lg border border-brand-border text-xs text-brand-muted hover:text-red-400 hover:border-red-500/30 flex items-center justify-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          Log Out &amp; Clear Session
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmitLogin} className="p-4 space-y-3.5">
      <div className="p-3.5 rounded-xl bg-brand-card border border-brand-border space-y-1">
        <div className="flex items-center gap-2 text-sm font-semibold text-brand-text">
          <Shield className="w-4 h-4 text-brand-accent" />
          Connect Your Vaultify Account
        </div>
        <p className="text-[11px] text-brand-muted leading-relaxed">
          Keys are derived locally via PBKDF2-SHA-256 and never sent to servers or web pages.
        </p>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-brand-muted mb-1">
          Account Email
        </label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
          autoFocus
          className="w-full px-3 py-2 rounded-lg bg-brand-surface border border-brand-border text-sm text-brand-text focus:outline-none focus:border-brand-accent"
        />
      </div>

      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-brand-muted mb-1">
          Master Password
        </label>
        <div className="relative">
          <input
            type={showPw ? 'text' : 'password'}
            value={masterPassword}
            onChange={(e) => setMasterPassword(e.target.value)}
            placeholder="Your master password"
            required
            className="w-full pl-3 pr-9 py-2 rounded-lg bg-brand-surface border border-brand-border text-sm text-brand-text focus:outline-none focus:border-brand-accent"
          />
          <button
            type="button"
            onClick={() => setShowPw((v) => !v)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-brand-muted hover:text-brand-text"
            aria-label={showPw ? 'Hide master password' : 'Show master password'}
          >
            {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={busy}
        className="w-full py-2.5 rounded-lg bg-brand-accent hover:bg-brand-accentLight text-brand-bg font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
      >
        <LogIn className="w-3.5 h-3.5" />
        {busy ? 'Authenticating Zero-Knowledge…' : 'Sign In & Unlock'}
      </button>

      <div className="text-center pt-1">
        <button
          type="button"
          onClick={onOpenOptions}
          className="text-[11px] text-brand-muted hover:text-brand-accent underline"
        >
          Configure Server API URL &amp; Auto-Lock Options
        </button>
      </div>
    </form>
  );
};

