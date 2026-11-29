import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Shield, ArrowRight, AlertCircle, CheckCircle, Eye, EyeOff, AlertTriangle } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { toast } from '../store/useToastStore';

const calcStrength = (pwd: string) => {
  let score = 0;
  if (pwd.length >= 10) score += 20;
  if (pwd.length >= 14) score += 20;
  if (pwd.length >= 18) score += 10;
  if (/[A-Z]/.test(pwd)) score += 15;
  if (/[a-z]/.test(pwd)) score += 10;
  if (/[0-9]/.test(pwd)) score += 15;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 10;
  return Math.min(score, 100);
};

const getStrengthLabel = (score: number) => {
  if (score < 30) return { label: 'Very Weak', color: 'bg-red-500', text: 'text-red-400' };
  if (score < 55) return { label: 'Weak', color: 'bg-amber-500', text: 'text-amber-400' };
  if (score < 75) return { label: 'Good', color: 'bg-yellow-400', text: 'text-yellow-400' };
  if (score < 90) return { label: 'Strong', color: 'bg-brand-accent', text: 'text-brand-accent' };
  return { label: 'Very Strong', color: 'bg-brand-accent', text: 'text-brand-accent' };
};

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { register, isLoading, error, clearError } = useAuthStore();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const strength = calcStrength(password);
  const strengthInfo = getStrengthLabel(strength);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    if (password !== confirmPassword) {
      toast.error('Password Mismatch', 'Passwords do not match.');
      return;
    }
    if (password.length < 10) {
      toast.error('Weak Password', 'Master password must be at least 10 characters.');
      return;
    }
    try {
      await register(name, email, password);
      toast.success('Vault Created', 'Zero-knowledge encryption keys generated locally.');
      navigate('/dashboard');
    } catch (err: any) {
      toast.error('Registration Failed', err.message || 'Error creating account.');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-brand-bg relative overflow-hidden">
      <div className="absolute inset-0 bg-hero-radial pointer-events-none" />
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
        <div className="text-center mb-8">
          <div className="inline-flex p-3.5 rounded-2xl bg-brand-accent/15 border border-brand-accent/30 shadow-glow-brand mb-4">
            <Shield className="w-7 h-7 text-brand-accent" />
          </div>
          <h1 className="text-2xl font-display font-extrabold text-brand-text tracking-tight">Create Your Vault</h1>
          <p className="text-sm text-brand-muted mt-1">AES-256-GCM · PBKDF2-SHA-512 · Zero-Knowledge</p>
        </div>

        <div className="bg-brand-card border border-brand-border rounded-2xl p-6 shadow-card-hover">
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

          {/* Warning banner */}
          <div className="mb-5 p-3 rounded-xl bg-brand-warning/10 border border-brand-warning/30 text-brand-warning text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Your master password cannot be recovered. Store it securely — this is Zero-Knowledge.</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Name */}
            <div>
              <label className="block text-xs font-medium text-brand-muted mb-1.5">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alice Smith"
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-brand-surface border border-brand-border text-brand-text placeholder:text-brand-muted/50 text-sm focus:outline-none focus:border-brand-accent/60 focus:ring-2 focus:ring-brand-accent/20 transition-all"
              />
            </div>

            {/* Email */}
            <div>
              <label className="block text-xs font-medium text-brand-muted mb-1.5">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alice@example.com"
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 10 characters"
                  required
                  autoComplete="new-password"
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
              {/* Strength meter */}
              {password && (
                <div className="mt-2 space-y-1">
                  <div className="h-1.5 w-full bg-brand-border rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 rounded-full ${strengthInfo.color}`}
                      style={{ width: `${strength}%` }}
                    />
                  </div>
                  <div className={`text-[11px] font-medium ${strengthInfo.text}`}>{strengthInfo.label}</div>
                </div>
              )}
            </div>

            {/* Confirm Password */}
            <div>
              <label className="block text-xs font-medium text-brand-muted mb-1.5">Confirm Master Password</label>
              <div className="relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter master password"
                  required
                  autoComplete="new-password"
                  className={`w-full px-3.5 py-2.5 pr-10 rounded-xl bg-brand-surface border text-brand-text placeholder:text-brand-muted/50 text-sm focus:outline-none focus:ring-2 transition-all ${
                    confirmPassword && password !== confirmPassword
                      ? 'border-red-500/60 focus:ring-red-500/20'
                      : confirmPassword && password === confirmPassword
                      ? 'border-brand-accent/60 focus:ring-brand-accent/20'
                      : 'border-brand-border focus:border-brand-accent/60 focus:ring-brand-accent/20'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(!showConfirm)}
                  className="absolute inset-y-0 right-3 flex items-center text-brand-muted hover:text-brand-text"
                  tabIndex={-1}
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {confirmPassword && password !== confirmPassword && (
                <p className="text-[11px] text-red-400 mt-1">Passwords do not match</p>
              )}
              {confirmPassword && password === confirmPassword && (
                <div className="flex items-center gap-1 text-[11px] text-brand-accent mt-1">
                  <CheckCircle className="w-3 h-3" /> Passwords match
                </div>
              )}
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-brand-accent text-brand-bg font-bold text-sm hover:bg-brand-accentLight disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-glow-brand mt-2"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-brand-bg/30 border-t-brand-bg rounded-full animate-spin" />
                  Generating Keys…
                </>
              ) : (
                <>
                  Create Encrypted Vault
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-brand-border text-center text-xs text-brand-muted">
            Already have a vault?{' '}
            <Link to="/login" className="text-brand-accent hover:text-brand-accentLight font-semibold transition-colors">
              Log In
            </Link>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
