import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Shield, ArrowRight, AlertCircle, CheckCircle, Lock } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../components/ui/Card';
import { useAuthStore } from '../store/useAuthStore';
import { toast } from '../store/useToastStore';

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { register, isLoading, error, clearError } = useAuthStore();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const calculatePasswordStrength = (pwd: string) => {
    let score = 0;
    if (pwd.length >= 12) score += 25;
    if (pwd.length >= 16) score += 25;
    if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score += 25;
    if (/[0-9]/.test(pwd) && /[^A-Za-z0-9]/.test(pwd)) score += 25;
    return score;
  };

  const strength = calculatePasswordStrength(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();

    if (password !== confirmPassword) {
      toast.error('Password Mismatch', 'Master password and confirmation do not match.');
      return;
    }

    if (password.length < 10) {
      toast.error('Weak Password', 'Master password must be at least 10 characters.');
      return;
    }

    try {
      await register(name, email, password);
      toast.success('Account Created', 'Zero-knowledge keys generated and initialized.');
      navigate('/vault');
    } catch (err: any) {
      toast.error('Registration Failed', err.message || 'Error creating account.');
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 shadow-glow-cyan mb-2">
            <Shield className="w-8 h-8" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Create Your Vault
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            End-to-End Client Encrypted with AES-256-GCM &amp; PBKDF2
          </p>
        </div>

        <Card variant="glow">
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">
              <Lock className="w-4 h-4 text-cyan-400" />
              New Account Registration
            </CardTitle>
            <CardDescription className="text-xs">
              Vaultify never sees, stores, or transmits your Master Password.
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
                label="Full Name"
                placeholder="Alice Developer"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />

              <Input
                label="Email Address"
                type="email"
                placeholder="alice@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />

              <Input
                label="Master Password"
                placeholder="Minimum 10 characters (high entropy)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                isPasswordToggleable
                required
                autoComplete="new-password"
              />

              {/* Password Strength Indicator */}
              {password && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-400">Master Password Entropy:</span>
                    <span
                      className={`font-semibold ${
                        strength < 50
                          ? 'text-red-400'
                          : strength < 75
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                      }`}
                    >
                      {strength < 50 ? 'Weak' : strength < 75 ? 'Good' : 'Very Strong'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-vault-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        strength < 50
                          ? 'bg-red-500 w-1/3'
                          : strength < 75
                          ? 'bg-amber-500 w-2/3'
                          : 'bg-emerald-500 w-full'
                      }`}
                    />
                  </div>
                </div>
              )}

              <Input
                label="Confirm Master Password"
                placeholder="Re-enter your master password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                isPasswordToggleable
                required
                autoComplete="new-password"
              />

              <div className="p-3 rounded-lg bg-vault-950 border border-vault-800 text-[11px] text-slate-400 space-y-1">
                <div className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 text-cyan-400" />
                  Zero-Knowledge Guarantee:
                </div>
                If you forget your master password, your vault cannot be recovered by anyone. Store your master password securely.
              </div>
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
                Create Encrypted Vault
              </Button>

              <div className="text-center text-xs text-slate-400">
                Already have a vault?{' '}
                <Link to="/login" className="text-cyan-400 hover:text-cyan-300 font-semibold underline underline-offset-4">
                  Log In
                </Link>
              </div>
            </CardFooter>
          </form>
        </Card>
      </div>
    </div>
  );
};

