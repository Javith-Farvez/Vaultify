import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Search,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { useVaultStore } from '../store/useVaultStore';
import { auditVaultHealth, checkPwnedPasswordKAnonymity } from '../lib/crypto/auditor';
import { toast } from '../store/useToastStore';

export const SecurityAuditorPage: React.FC = () => {
  const { items, selectItem } = useVaultStore();
  const [breachCheckingId, setBreachCheckingId] = useState<string | null>(null);
  const [breachResults, setBreachResults] = useState<Record<string, number>>({});

  const report = useMemo(() => {
    return auditVaultHealth(items);
  }, [items]);

  const handleCheckBreach = async (itemId: string, password?: string) => {
    if (!password) return;
    setBreachCheckingId(itemId);
    try {
      const count = await checkPwnedPasswordKAnonymity(password);
      setBreachResults((prev) => ({ ...prev, [itemId]: count }));
      if (count > 0) {
        toast.error('Breach Detected', `This password appeared in ${count.toLocaleString()} known data breaches! Change it immediately.`);
      } else {
        toast.success('Clean Password', 'No known breaches found via k-Anonymity privacy lookup.');
      }
    } catch (err: any) {
      toast.error('Check Failed', err.message);
    } finally {
      setBreachCheckingId(null);
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10';
    if (score >= 60) return 'text-amber-400 border-amber-500/40 bg-amber-500/10';
    return 'text-red-400 border-red-500/40 bg-red-500/10';
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 text-cyan-400" />
            Vault Security &amp; Health Auditor
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Zero-Knowledge in-memory cryptographic analysis: weak passwords, reuse detection, and k-Anonymity breach verification.
          </p>
        </div>

        <Link to="/vault">
          <Button variant="outline" size="sm" leftIcon={<Lock className="w-4 h-4" />}>
            Back to Vault
          </Button>
        </Link>
      </div>

      {/* Overview Metric Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Security Score */}
        <div className={`p-4 rounded-2xl border ${getScoreColor(report.overallScore)} flex items-center justify-between`}>
          <div>
            <span className="text-[11px] uppercase font-bold tracking-wider block opacity-80">
              Vault Health Score
            </span>
            <span className="text-3xl font-extrabold tracking-tight font-mono">
              {report.overallScore}/100
            </span>
          </div>
          {report.overallScore >= 80 ? (
            <ShieldCheck className="w-10 h-10 opacity-80" />
          ) : (
            <AlertTriangle className="w-10 h-10 opacity-80" />
          )}
        </div>

        {/* Weak Passwords */}
        <div className="p-4 rounded-2xl bg-vault-900 border border-vault-800 flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block">
              Weak Credentials
            </span>
            <span className={`text-3xl font-extrabold font-mono ${report.weakCount > 0 ? 'text-amber-400' : 'text-slate-200'}`}>
              {report.weakCount}
            </span>
          </div>
          <span className="text-xs text-slate-500">of {report.totalCredentials} logins</span>
        </div>

        {/* Reused Passwords */}
        <div className="p-4 rounded-2xl bg-vault-900 border border-vault-800 flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block">
              Reused Passwords
            </span>
            <span className={`text-3xl font-extrabold font-mono ${report.reusedCount > 0 ? 'text-red-400' : 'text-slate-200'}`}>
              {report.reusedCount}
            </span>
          </div>
          <span className="text-xs text-slate-500">{report.reusedGroups.length} groups</span>
        </div>

        {/* Insecure Transport */}
        <div className="p-4 rounded-2xl bg-vault-900 border border-vault-800 flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase font-bold tracking-wider text-slate-400 block">
              Insecure HTTP URLs
            </span>
            <span className={`text-3xl font-extrabold font-mono ${report.insecureHttpCount > 0 ? 'text-amber-400' : 'text-slate-200'}`}>
              {report.insecureHttpCount}
            </span>
          </div>
          <span className="text-xs text-slate-500">Unencrypted</span>
        </div>
      </div>

      {/* Health Findings Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Reused Passwords Panel */}
        <Card variant="default">
          <CardHeader>
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-red-400">
              <AlertTriangle className="w-4 h-4" />
              Reused Passwords Detected ({report.reusedGroups.length} Clusters)
            </CardTitle>
            <CardDescription className="text-xs">
              Reusing credentials means a single website breach compromises multiple accounts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {report.reusedGroups.length === 0 ? (
              <div className="py-6 text-center text-xs text-emerald-400 flex flex-col items-center gap-1.5">
                <CheckCircle2 className="w-6 h-6" />
                <span>Zero reused credentials found. Excellent security hygiene!</span>
              </div>
            ) : (
              report.reusedGroups.map((group, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-vault-950 border border-red-500/20 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-semibold text-slate-200">Reused across {group.count} accounts:</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-red-500/10 text-red-400 font-mono">
                      High Risk
                    </span>
                  </div>
                  <div className="space-y-1">
                    {group.items.map((item) => (
                      <div key={item.id} className="flex justify-between items-center text-xs text-slate-300 pl-2 border-l-2 border-red-500/40">
                        <span className="truncate">{item.title} ({item.username || 'No user'})</span>
                        <Link
                          to="/vault"
                          onClick={() => {
                            const fullItem = items.find((i) => i.id === item.id);
                            if (fullItem) selectItem(fullItem);
                          }}
                          className="text-cyan-400 hover:underline text-[11px] shrink-0"
                        >
                          Change Password
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Weak Passwords Panel */}
        <Card variant="default">
          <CardHeader>
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-amber-400">
              <ShieldAlert className="w-4 h-4" />
              Weak Credentials ({report.weakCount})
            </CardTitle>
            <CardDescription className="text-xs">
              Passwords with low entropy or missing character complexity.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {report.weakItems.length === 0 ? (
              <div className="py-6 text-center text-xs text-emerald-400 flex flex-col items-center gap-1.5">
                <CheckCircle2 className="w-6 h-6" />
                <span>All passwords meet strength criteria.</span>
              </div>
            ) : (
              report.weakItems.map((item) => (
                <div key={item.id} className="p-3 rounded-xl bg-vault-950 border border-vault-800 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-white block">{item.title}</span>
                    <span className="text-[11px] text-amber-400 font-mono">Strength: {item.label} ({item.score}/100)</span>
                  </div>
                  <Link
                    to="/vault"
                    onClick={() => {
                      const fullItem = items.find((i) => i.id === item.id);
                      if (fullItem) selectItem(fullItem);
                    }}
                  >
                    <Button variant="outline" size="sm">
                      Upgrade
                    </Button>
                  </Link>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* k-Anonymity Breach Verification Table */}
      <Card variant="default">
        <CardHeader>
          <div className="flex justify-between items-start">
            <div>
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                k-Anonymity Data Breach Audit
              </CardTitle>
              <CardDescription className="text-xs mt-1">
                Verify if your stored passwords appear in known public data breaches using the SHA-1 k-Anonymity protocol.
                Your password or full hash is <strong>never</strong> sent to any external server.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {items.filter((i) => i.type === 'login' && i.password).slice(0, 10).map((item) => {
              const breachCount = breachResults[item.id];
              const isChecking = breachCheckingId === item.id;

              return (
                <div key={item.id} className="p-3 rounded-xl bg-vault-950 border border-vault-800 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-white block truncate">{item.title}</span>
                    <span className="text-[11px] text-slate-400 truncate block">{item.username || 'Credentials'}</span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {breachCount !== undefined && (
                      <span
                        className={`text-xs font-mono font-bold px-2.5 py-1 rounded-full ${
                          breachCount > 0
                            ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                            : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        }`}
                      >
                        {breachCount > 0 ? `${breachCount.toLocaleString()} Breaches!` : 'Clean (0 Breaches)'}
                      </span>
                    )}

                    <Button
                      variant="secondary"
                      size="sm"
                      isLoading={isChecking}
                      onClick={() => handleCheckBreach(item.id, item.password)}
                      leftIcon={<Search className="w-3.5 h-3.5" />}
                    >
                      {breachCount !== undefined ? 'Recheck' : 'Check Breach'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
