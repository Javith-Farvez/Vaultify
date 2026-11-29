import React, { useState } from 'react';
import { Shield, Lock, Unlock, LogOut, AlertCircle } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../components/ui/Card';
import { useAuthStore } from '../store/useAuthStore';
import { useVaultStore } from '../store/useVaultStore';
import { toast } from '../store/useToastStore';

export const LockScreenPage: React.FC = () => {
  const { user, unlockVault, logout, isLoading, error, clearError } = useAuthStore();
  const { loadAndDecryptVault } = useVaultStore();
  const [masterPassword, setMasterPassword] = useState('');

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();

    if (!masterPassword) {
      toast.error('Validation Error', 'Please enter your master password.');
      return;
    }

    try {
      await unlockVault(masterPassword);
      // Decrypt items into in-memory state
      await loadAndDecryptVault();
      toast.success('Vault Unlocked', 'Decrypted in-memory with non-extractable MEK.');
    } catch (err: any) {
      toast.error('Unlock Failed', err.message || 'Incorrect master password.');
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 mb-2">
            <Lock className="w-8 h-8" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Vault is Locked
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Session active for <span className="text-slate-200 font-medium">{user?.email}</span>
          </p>
        </div>

        <Card variant="glow">
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">
              <Shield className="w-4 h-4 text-cyan-400" />
              Re-enter Master Password
            </CardTitle>
            <CardDescription className="text-xs">
              Cryptographic keys were scrubbed from memory for your security.
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleUnlock}>
            <CardContent className="space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <Input
                label="Master Password"
                placeholder="Enter password to derive encryption key"
                value={masterPassword}
                onChange={(e) => setMasterPassword(e.target.value)}
                isPasswordToggleable
                autoFocus
                required
              />
            </CardContent>

            <CardFooter className="flex flex-col gap-3">
              <Button
                type="submit"
                variant="primary"
                size="md"
                className="w-full font-bold shadow-glow-cyan"
                isLoading={isLoading}
                leftIcon={<Unlock className="w-4 h-4" />}
              >
                Unlock Vault
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full text-slate-400 hover:text-slate-200"
                onClick={logout}
                leftIcon={<LogOut className="w-3.5 h-3.5" />}
              >
                Log Out Instead
              </Button>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  );
};

