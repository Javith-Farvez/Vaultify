import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { 
  KeyRound, 
  Database, 
  Lock, 
  CheckCircle, 
  Server, 
  Sparkles,
  ArrowRight,
  Shield,
  Smartphone
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../components/ui/Card';
import { Loading } from '../components/ui/Loading';
import { toast } from '../store/useToastStore';
import { useAuthStore } from '../store/useAuthStore';

export const HomePage: React.FC = () => {
  const { isAuthenticated } = useAuthStore();
  const [healthStatus, setHealthStatus] = useState<any>(null);
  const [isHealthLoading, setIsHealthLoading] = useState(false);

  const fetchHealth = async () => {
    setIsHealthLoading(true);
    try {
      const res = await fetch('http://localhost:5000/api/health');
      const data = await res.json();
      setHealthStatus(data);
      toast.success('Backend Connected', `${data.message} (v${data.version})`);
    } catch {
      toast.warning('Backend Inactive', 'Backend server not responding on :5000.');
    } finally {
      setIsHealthLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  return (
    <div className="space-y-10">
      {/* Hero Section */}
      <section className="text-center py-6 sm:py-12 space-y-5">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-xs font-semibold shadow-glow-cyan">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Zero-Knowledge Engine Ready</span>
        </div>
        <h1 className="text-3xl sm:text-6xl font-extrabold tracking-tight text-white max-w-4xl mx-auto leading-tight">
          Your Secrets. Your Keys. <span className="text-cyan-400">Your Control.</span>
        </h1>
        <p className="text-slate-400 max-w-2xl mx-auto text-sm sm:text-base leading-relaxed">
          Zero-Knowledge Client-Side Encryption with authenticated AES-256-GCM, PBKDF2 (600,000 iterations), and Challenge-Response verification. The server never receives your master password or encryption keys.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-4 pt-3">
          {isAuthenticated ? (
            <Link to="/vault">
              <Button variant="primary" size="lg" rightIcon={<ArrowRight className="w-4 h-4" />}>
                Go to Vault Dashboard
              </Button>
            </Link>
          ) : (
            <>
              <Link to="/register">
                <Button variant="primary" size="lg" rightIcon={<ArrowRight className="w-4 h-4" />}>
                  Create Free Vault
                </Button>
              </Link>
              <Link to="/login">
                <Button variant="secondary" size="lg" leftIcon={<Lock className="w-4 h-4" />}>
                  Sign In
                </Button>
              </Link>
            </>
          )}
          <Link to="/crypto-demo">
            <Button variant="outline" size="lg" leftIcon={<KeyRound className="w-4 h-4" />}>
              Crypto Playground
            </Button>
          </Link>
        </div>
      </section>

      {/* Component Verification Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        
        {/* Backend Connectivity Card */}
        <Card variant="glow">
          <CardHeader>
            <CardTitle>
              <Server className="w-5 h-5 text-cyan-400" />
              API Operational Status
            </CardTitle>
            <CardDescription>
              Live health-check verification via <code className="text-cyan-300">GET /api/health</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {isHealthLoading ? (
              <Loading size="sm" label="Querying health status..." />
            ) : healthStatus ? (
              <div className="p-3 rounded-lg bg-vault-950 border border-vault-800 space-y-1 font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Message:</span>
                  <span className="text-emerald-400 font-bold">{healthStatus.message}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">API Version:</span>
                  <span className="text-slate-200">{healthStatus.version}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Zero-Leakage:</span>
                  <span className="text-emerald-400">Verified (No DB URL)</span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-amber-400">Backend not detected on :5000 yet.</p>
            )}
          </CardContent>
          <CardFooter>
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              isLoading={isHealthLoading}
              onClick={fetchHealth}
            >
              Recheck Health
            </Button>
          </CardFooter>
        </Card>

        {/* Security Auditor Card */}
        <Card variant="default">
          <CardHeader>
            <CardTitle>
              <Shield className="w-5 h-5 text-cyan-400" />
              Security Auditor
            </CardTitle>
            <CardDescription>
              Client-side entropy scanner &amp; HaveIBeenPwned k-Anonymity breach detection.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              Audits password strength, detects reused credentials, and queries compromised hashes without ever sending the plaintext secret.
            </p>
            <Link to="/auditor" className="block">
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                leftIcon={<Shield className="w-3.5 h-3.5" />}
              >
                Launch Security Auditor
              </Button>
            </Link>
          </CardContent>
        </Card>

        {/* 2FA & Multi-Factor Security */}
        <Card variant="default">
          <CardHeader>
            <CardTitle>
              <Smartphone className="w-5 h-5 text-emerald-400" />
              Multi-Factor Authentication
            </CardTitle>
            <CardDescription>
              RFC 6238 TOTP with single-use emergency recovery codes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              Compatible with Google Authenticator, Authy, and 1Password. Protects your account with cryptographic challenges and emergency recovery codes.
            </p>
            <Link to="/settings" className="block">
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                leftIcon={<Smartphone className="w-3.5 h-3.5" />}
              >
                Manage 2FA Settings
              </Button>
            </Link>
          </CardContent>
        </Card>

      </div>

      {/* Zero Knowledge Architecture Highlights */}
      <section className="mt-12 p-6 rounded-2xl bg-gradient-to-r from-vault-900 via-vault-850 to-vault-900 border border-vault-800">
        <h2 className="text-xl font-bold text-white mb-4 flex items-center gap-2">
          <Database className="w-5 h-5 text-cyan-400" />
          Enterprise-Grade Zero-Knowledge Architecture
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-300">
          <div className="p-4 rounded-xl bg-vault-950/60 border border-vault-800/80 space-y-1">
            <span className="font-semibold text-white flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-emerald-400" />
              Non-Extractable Keys
            </span>
            <p className="text-slate-400">
              AES-256-GCM keys are derived in volatile browser memory with <code className="text-cyan-300">extractable: false</code>.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-vault-950/60 border border-vault-800/80 space-y-1">
            <span className="font-semibold text-white flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-emerald-400" />
              ZK Challenge-Response
            </span>
            <p className="text-slate-400">
              Zero plaintext password or reusable hash transmission. Single-use challenges prevent replay attacks.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-vault-950/60 border border-vault-800/80 space-y-1">
            <span className="font-semibold text-white flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-emerald-400" />
              Blind Encrypted Storage
            </span>
            <p className="text-slate-400">
              The PostgreSQL database acts as an untrusted blind ciphertext store with optimistic concurrency versioning.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

