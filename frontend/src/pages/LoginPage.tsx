import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Shield, Lock, ArrowRight, AlertCircle, Smartphone, Eye, EyeOff } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { toast } from '../store/useToastStore';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login, isLoading, error, clearError } = useAuthStore();

  const [email, setEmail] = useState('');
  const [masterPassword, setMasterPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
      toast.error('2FA Required', 'Please enter your 6-digit TOTP code.');
      return;
    }
    try {
      await login(email, masterPassword, showTwoFactorInput ? totpCode.trim() : undefined);
      toast.success('Welcome Back', 'Vault unlocked with zero-knowledge keys.');
      navigate('/dashboard');
    } catch (err: any) {
      if (err.twoFactorRequired || err.message?.toLowerCase().includes('two-factor')) {
        setShowTwoFactorInput(true);
        toast.info('2FA Required', 'Enter your authenticator code to continue.');
        return;
      }
      toast.error('Authentication Failed', err.message || 'Invalid credentials.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-brand-bg relative overflow-hidden">
      {/* Background radial glow */}
      <div className="absolute inset-0 bg-hero-radial pointer-events-none" />
      {/* Dot grid */}
      <div
        className="absolute inset-0 opacity-[0.03] pointer-events-none"
        style={{ backgroundImage: 'radial-gradient(circle, #43D17D 1px, transparent 1px)', backgroundSize: '28px 28px' }}
      />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative w-full max-w-sm"
      >
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex p-3.5 rounded-2xl bg-brand-accent/15 border border-brand-accent/30 shadow-glow-brand mb-4">
            <Shield className="w-7 h-7 text-brand-accent" />
          </div>
          <h1 className="text-2xl font-display font-extrabold text-brand-text tracking-tight">Welcome Back</h1>
          <p className="text-sm text-brand-muted mt-1">Zero-knowledge authentication</p>
        </div>

        {/* Card */}
        <div className="bg-brand-card border border-brand-border rounded-2xl p-6 shadow-card-hover">
          {/* Error */}
          {error && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </motion.div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email */}
            <div>
              <label className="block text-xs font-medium text-brand-muted mb-1.5">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
                className="w-full px-3.5 py-2.5 rounded-xl bg-brand-surface border border-brand-border text-brand-text placeholder:text-brand-muted/50 text-sm focus:outline-none focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20 transition-all"
              />
            </div>

            {/* Master Password */}
            <div>
              <label className="block text-xs font-medium text-brand-muted mb-1.5">Master Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={masterPassword}
                  onChange={(e) => setMasterPassword(e.target.value)}
                  placeholder="Your master password"
                  required
                  autoComplete="current-password"
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-brand-surface border border-brand-border text-brand-text placeholder:text-brand-muted/50 text-sm focus:outline-none focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-3 flex items-center text-brand-muted hover:text-brand-text"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-brand-muted mt-1.5">Derives your encryption key locally — never transmitted.</p>
            </div>

            {/* 2FA */}
            {showTwoFactorInput && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="pt-3 border-t border-brand-border space-y-2"
              >
                <div className="flex items-center gap-2 text-brand-accent text-xs font-semibold">
                  <Smartphone className="w-3.5 h-3.5" />
                  Two-Factor Authentication
                </div>
                <input
                  type="text"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="6-digit TOTP or recovery code"
                  autoFocus
                  maxLength={32}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-brand-surface border border-brand-border text-brand-text placeholder:text-brand-muted/50 text-sm focus:outline-none focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20 transition-all font-mono tracking-widest text-center"
                />
              </motion.div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-brand-accent text-brand-bg font-bold text-sm hover:bg-brand-accentLight disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-glow-brand mt-2"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-brand-bg/30 border-t-brand-bg rounded-full animate-spin" />
                  Authenticating…
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  Unlock Vault
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-brand-border text-center text-xs text-brand-muted">
            Don&apos;t have an account?{' '}
            <Link to="/register" className="text-brand-accent hover:text-brand-accentLight font-semibold transition-colors">
              Create Account
            </Link>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
