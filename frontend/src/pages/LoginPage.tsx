import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Shield, Lock, ArrowRight, AlertCircle, KeyRound, Smartphone } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../components/ui/Card';
import { useAuthStore } from '../store/useAuthStore';
import { toast } from '../store/useToastStore';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login, isLoading, error, clearError } = useAuthStore();

  const [email, setEmail] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [showTwoFactorInput, setShowTwoFactorInput] = useState(false);
  const [totpCode, setTotpCode] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();

    if (!email || !masterPassword) {
      toast.error('Validation Error', 'Please enter both email and master password.');
      return;
    }

    if (showTwoFactorInput && !totpCode.trim()) {
      toast.error('2FA Required', 'Please enter your 6-digit TOTP code or recovery code.');
      return;
    }

    try {
      await login(email, masterPassword, showTwoFactorInput ? totpCode.trim() : undefined);
      toast.success('Welcome to Vaultify', 'Vault unlocked with client-side Zero-Knowledge keys.');
      navigate('/vault');
    } catch (err: any) {
      if (err.twoFactorRequired || err.message?.toLowerCase().includes('two-factor')) {
        setShowTwoFactorInput(true);
        toast.info('2FA Challenge', 'Two-Factor Authentication is active for this account. Enter your verification code.');
        return;
      }
      toast.error('Authentication Failed', err.message || 'Invalid credentials or challenge mismatch.');
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 shadow-glow-cyan mb-2">
            <Shield className="w-8 h-8" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Unlock Your Vault
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Zero-Knowledge Challenge-Response Authentication
          </p>
        </div>

        <Card variant="glow">
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">
              <KeyRound className="w-4 h-4 text-cyan-400" />
              Sign In to Vaultify
            </CardTitle>
            <CardDescription className="text-xs">
              Your master password never traverses the network in plaintext.
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleSubmit}>
            <CardContent className="space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <Input
                label="Account Email"
                type="email"
                placeholder="developer@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />

              <Input
                label="Master Password"
                placeholder="Enter your secret master password"
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                isPasswordToggleable
                required
                autoComplete="current-password"
                helperText="Derives single-use challenge response and in-memory MEK."
              />

              {showTwoFactorInput && (
                <div className="pt-2 border-t border-slate-800 space-y-2 animate-in fade-in slide-in-from-top-2">
                  <div className="flex items-center gap-2 text-cyan-400 text-xs font-semibold">
                    <Smartphone className="w-4 h-4" />
                    <span>Two-Factor Authentication</span>
                  </div>
                  <Input
                    label="Verification / Recovery Code"
                    placeholder="e.g. 123456 or 8-char recovery code"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    required
                    autoFocus
                    helperText="Enter 6-digit TOTP from your authenticator app, or backup recovery code."
                  />
                </div>
              )}
            </CardContent>

            <CardFooter className="flex flex-col gap-3">
              <Button
                type="submit"
                variant="primary"
                size="md"
                className="w-full font-bold shadow-glow-cyan"
                isLoading={isLoading}
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                Authenticate & Unlock
              </Button>

              <div className="text-center text-xs text-slate-400">
                Don&apos;t have an account?{' '}
                <Link to="/register" className="text-cyan-400 hover:text-cyan-300 font-semibold underline underline-offset-4">
                  Create Account
                </Link>
              </div>
            </CardFooter>
          </form>
        </Card>

        <div className="text-center">
          <Link
            to="/crypto-demo"
            className="text-[11px] text-slate-500 hover:text-slate-400 flex items-center justify-center gap-1"
          >
            <Lock className="w-3 h-3" />
            Looking for Cryptography Playground?
          </Link>
        </div>
      </div>
    </div>
  );
};

