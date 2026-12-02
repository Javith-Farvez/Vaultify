import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, RefreshCw, ArrowLeft, CheckCircle, AlertCircle, Info } from 'lucide-react';
import { useVaultStore } from '../../store/useVaultStore';
import { checkVaultBreaches, VaultBreachSummary } from '../../lib/security/breachMonitor';
import { toast } from '../../store/useToastStore';

type BreachFilter = 'all' | 'exposed' | 'safe' | 'error';

export const BreachReport: React.FC = () => {
  const { items } = useVaultStore();
  const [breachSummary, setBreachSummary] = useState<VaultBreachSummary | null>(null);
  const [scanning, setScanning] = useState(false);
  const [filter, setFilter] = useState<BreachFilter>('all');

  const logins = useMemo(() => items.filter((i) => i.type === 'login' && i.password), [items]);

  const handleScanNow = async () => {
    setScanning(true);
    try {
      const summary = await checkVaultBreaches(items);
      setBreachSummary(summary);
      if (summary.exposedCount > 0) {
        toast.error(
          'Breach Exposure Detected',
          `${summary.exposedCount} password(s) appeared in known breaches.`
        );
      } else if (summary.errorCount > 0) {
        toast.warning(
          'Incomplete Breach Scan',
          `${summary.errorCount} item(s) could not be checked.`
        );
      } else {
        toast.success('Breach Scan Complete', 'No checked passwords appeared in HIBP dataset.');
      }
    } catch (err: any) {
      toast.error('Scan Failed', err.message);
    } finally {
      setScanning(false);
    }
  };

  const rows = useMemo(() => {
    if (!breachSummary) return [];
    return Object.values(breachSummary.results).filter((r) => {
      if (filter === 'exposed') return r.exposed;
      if (filter === 'safe') return !r.exposed && !r.error;
      if (filter === 'error') return Boolean(r.error);
      return true;
    });
  }, [breachSummary, filter]);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            to="/security"
            className="inline-flex items-center gap-1.5 text-xs text-brand-muted hover:text-brand-accent mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Security Center
          </Link>
          <h1 className="text-2xl font-display font-bold text-brand-text flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-brand-accent" />
            Password Breach Report
          </h1>
          <p className="text-sm text-brand-muted mt-0.5">
            Privacy-preserving k-Anonymity check against Have I Been Pwned Pwned Passwords.
          </p>
        </div>
        <button
          onClick={handleScanNow}
          disabled={scanning || logins.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-accent text-brand-bg font-bold text-xs hover:bg-brand-accentLight disabled:opacity-50 transition-colors shadow-glow-brand shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? 'Scanning…' : 'Scan Now'}
        </button>
      </div>

      {/* Warning Banner */}
      <div className="p-4 rounded-xl bg-amber-950/25 border border-amber-600/30 flex items-start gap-3 text-xs text-amber-200">
        <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p>
          Only the first 5 characters of a locally computed SHA-1 hash are sent to HIBP. Plaintext
          passwords never leave your browser. Unchecked or erroring passwords are{' '}
          <strong>not</strong> confirmed safe.
        </p>
      </div>

      {breachSummary ? (
        <>
          <div className="grid grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-brand-card border border-brand-border">
              <div className="text-2xl font-bold text-red-400">{breachSummary.exposedCount}</div>
              <div className="text-xs text-brand-muted">Exposed</div>
            </div>
            <div className="p-4 rounded-xl bg-brand-card border border-brand-border">
              <div className="text-2xl font-bold text-emerald-400">{breachSummary.safeCount}</div>
              <div className="text-xs text-brand-muted">Not Found in Dataset</div>
            </div>
            <div className="p-4 rounded-xl bg-brand-card border border-brand-border">
              <div className="text-2xl font-bold text-amber-400">{breachSummary.errorCount}</div>
              <div className="text-xs text-brand-muted">Not Checked / Error</div>
            </div>
          </div>

          <div className="flex gap-2">
            {(['all', 'exposed', 'safe', 'error'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize border transition-colors ${
                  filter === f
                    ? 'bg-brand-accent text-brand-bg border-brand-accent font-semibold'
                    : 'bg-brand-card border-brand-border text-brand-muted hover:text-brand-text'
                }`}
              >
                {f === 'safe' ? 'Not Found' : f}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-brand-border bg-brand-card overflow-hidden">
            {rows.length === 0 ? (
              <p className="text-sm text-brand-muted text-center py-8">No entries match filter.</p>
            ) : (
              <div className="divide-y divide-brand-border">
                {rows.map((r) => (
                  <div key={r.itemId} className="p-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-brand-text truncate">
                        {r.itemTitle}
                      </div>
                      <div className="text-xs text-brand-muted">
                        Password masked (••••••••)
                      </div>
                    </div>
                    {r.error ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-amber-400 shrink-0">
                        <AlertCircle className="w-4 h-4" /> Lookup Error
                      </span>
                    ) : r.exposed ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-400 shrink-0">
                        <ShieldAlert className="w-4 h-4" /> Exposed ({r.breachCount.toLocaleString()}x)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 shrink-0">
                        <CheckCircle className="w-4 h-4" /> Not Found
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-brand-border bg-brand-card p-10 text-center space-y-2">
          <p className="text-brand-text font-medium">No Breach Scan Run Yet</p>
          <p className="text-xs text-brand-muted">
            Click &ldquo;Scan Now&rdquo; to check {logins.length} login password(s) via k-Anonymity.
          </p>
        </div>
      )}
    </div>
  );
};

