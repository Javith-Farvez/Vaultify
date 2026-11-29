import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Lock, Unlock, LogOut, AlertCircle, Eye, EyeOff, Shield } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useVaultStore } from '../store/useVaultStore';
import { toast } from '../store/useToastStore';

export const LockScreenPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, unlockVault, logout, isLoading, error, clearError } = useAuthStore();
  const { loadAndDecryptVault } = useVaultStore();
  const [masterPassword, setMasterPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    if (!masterPassword) {
      toast.error('Required', 'Please enter your master password.');
      return;
    }
    try {
      await unlockVault(masterPassword);
      await loadAndDecryptVault();
      toast.success('Vault Unlocked', 'Decrypted in-memory with non-extractable MEK.');
      navigate('/dashboard');
    } catch (err: any) {
      toast.error('Unlock Failed', err.message || 'Incorrect master password.');
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-brand-bg relative overflow-hidden">
      <div className="absolute inset-0 bg-hero-radial pointer-events-none" />
      <div
        className="absolute inset-0 opacity-[0.03] pointer-events-none"
        style={{ backgroundImage: 'radial-gradient(circle, #43D17D 1px, transparent 1px)', backgroundSize: '28px 28px' }}
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="relative w-full max-w-sm"
      >
        {/* Animated lock */}
        <div className="text-center mb-8">
          <motion.div
            animate={{ y: [0, -4, 0] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
            className="inline-flex p-4 rounded-2xl bg-brand-warning/10 border border-brand-warning/30 mb-4"
          >
            <Lock className="w-8 h-8 text-brand-warning" />
          </motion.div>
          <h1 className="text-2xl font-display font-extrabold text-brand-text tracking-tight">Vault Locked</h1>
          <p className="text-sm text-brand-muted mt-1">
            Session active for{' '}
            <span className="text-brand-text font-medium">{user?.email}</span>
          </p>
          <p className="text-xs text-brand-muted mt-1">Your encryption keys were scrubbed from memory.</p>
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

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-brand-muted mb-1.5">Master Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={masterPassword}
                  onChange={(e) => setMasterPassword(e.target.value)}
                  placeholder="Enter to derive encryption key"
                  required
                  autoFocus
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
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-brand-accent text-brand-bg font-bold text-sm hover:bg-brand-accentLight disabled:opacity-50 transition-all shadow-glow-brand"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-brand-bg/30 border-t-brand-bg rounded-full animate-spin" />
                  Deriving Key…
                </>
              ) : (
                <>
                  <Unlock className="w-4 h-4" />
                  Unlock Vault
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-brand-border text-brand-muted hover:border-red-500/40 hover:text-red-400 text-sm font-medium transition-all"
            >
              <LogOut className="w-4 h-4" />
              Log Out Instead
            </button>
          </form>

          <div className="mt-4 pt-4 border-t border-brand-border flex items-center justify-center gap-2 text-xs text-brand-muted">
            <Shield className="w-3 h-3 text-brand-accent" />
            <span>AES-256-GCM · Non-extractable keys · Zero-Knowledge</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
