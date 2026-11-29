import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  KeyRound,
  StickyNote,
  CreditCard,
  UserCircle,
  Star,
  AlertTriangle,
  ShieldCheck,
  Plus,
  Zap,
  Copy,
  Pencil,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useVaultStore } from '../store/useVaultStore';
import { toast } from '../store/useToastStore';
import { VaultItem } from '../types';

// ── Stat Card ──────────────────────────────────────────────────────────────────
interface StatCardProps {
  icon: React.ElementType;
  label: string;
  value: number | string;
  color?: string;
  to?: string;
}
const StatCard: React.FC<StatCardProps> = ({ icon: Icon, label, value, color = 'text-brand-accent', to }) => (
  <motion.div
    whileHover={{ y: -2 }}
    className="p-5 rounded-2xl bg-brand-card border border-brand-border hover:border-brand-accent/30 transition-all"
  >
    <div className="flex items-start justify-between mb-3">
      <div className={`p-2 rounded-xl bg-brand-surface border border-brand-border`}>
        <Icon className={`w-4 h-4 ${color}`} />
      </div>
      {to && (
        <Link to={to} className="text-brand-muted hover:text-brand-accent transition-colors">
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      )}
    </div>
    <div className={`text-2xl font-display font-bold ${color} mb-0.5`}>{value}</div>
    <div className="text-xs text-brand-muted">{label}</div>
  </motion.div>
);

// ── Item type icon ─────────────────────────────────────────────────────────────
const TypeIcon: React.FC<{ type: VaultItem['type'] }> = ({ type }) => {
  const map = {
    login:    { icon: KeyRound,    color: 'text-brand-accent',   bg: 'bg-brand-accent/10' },
    note:     { icon: StickyNote,  color: 'text-purple-400',     bg: 'bg-purple-500/10' },
    card:     { icon: CreditCard,  color: 'text-blue-400',       bg: 'bg-blue-500/10' },
    identity: { icon: UserCircle,  color: 'text-amber-400',      bg: 'bg-amber-500/10' },
  };
  const cfg = map[type] || map.login;
  const Icon = cfg.icon;
  return (
    <div className={`p-2 rounded-lg ${cfg.bg}`}>
      <Icon className={`w-3.5 h-3.5 ${cfg.color}`} />
    </div>
  );
};

// ── Main Dashboard ─────────────────────────────────────────────────────────────
export const DashboardPage: React.FC = () => {
  const { user } = useAuthStore();
  const { items, isLoading, loadAndDecryptVault } = useVaultStore();

  useEffect(() => {
    if (items.length === 0) {
      loadAndDecryptVault().catch(() => {});
    }
  }, []);

  // Computed stats
  const loginItems = items.filter((i) => i.type === 'login');
  const weakPasswords = loginItems.filter((i) => i.password && i.password.length < 10);
  const passwords = loginItems.map((i) => i.password).filter(Boolean) as string[];
  const reusedPasswords = passwords.filter((p, idx) => passwords.indexOf(p) !== idx);
  const reusedCount = new Set(reusedPasswords).size;
  const securityScore = Math.max(
    0,
    100 - weakPasswords.length * 10 - reusedCount * 8
  );

  // Recent items
  const recent = [...items]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 5);

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied', `${label} copied to clipboard.`);
      setTimeout(() => {}, 30000);
    } catch {
      toast.error('Copy Failed', 'Clipboard access denied.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl font-display font-bold text-brand-text">
            Welcome back, <span className="text-brand-accent">{user?.name?.split(' ')[0] ?? 'User'}</span> 👋
          </h1>
          <p className="text-sm text-brand-muted mt-0.5">Your digital vault is protected and ready.</p>
        </div>
        <Link
          to="/passwords"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors shadow-glow-brand shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Item
        </Link>
      </motion.div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={KeyRound}     label="Total Passwords"  value={loginItems.length}  color="text-brand-accent"   to="/passwords" />
        <StatCard icon={AlertTriangle} label="Weak Passwords"   value={weakPasswords.length} color={weakPasswords.length > 0 ? 'text-brand-warning' : 'text-brand-accent'} to="/security" />
        <StatCard icon={RefreshCw}    label="Reused Passwords" value={reusedCount}         color={reusedCount > 0 ? 'text-red-400' : 'text-brand-accent'} to="/security" />
        <StatCard icon={ShieldCheck}  label="Security Score"   value={`${securityScore}%`} color={securityScore >= 80 ? 'text-brand-accent' : securityScore >= 50 ? 'text-brand-warning' : 'text-red-400'} to="/security" />
      </div>

      {/* Quick Actions */}
      <div>
        <h2 className="text-sm font-semibold text-brand-muted uppercase tracking-wider mb-3">Quick Actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { icon: Plus,      label: 'Add Password',     to: '/passwords',   color: 'text-brand-accent' },
            { icon: Zap,       label: 'Generate Password',to: '/generator',   color: 'text-purple-400' },
            { icon: ShieldCheck,label: 'Security Report', to: '/security',    color: 'text-blue-400' },
            { icon: Star,      label: 'Favorites',        to: '/passwords',   color: 'text-amber-400' },
          ].map(({ icon: Icon, label, to, color }) => (
            <Link
              key={label}
              to={to}
              className="flex flex-col items-center gap-2 p-4 rounded-xl bg-brand-card border border-brand-border hover:border-brand-accent/30 hover:bg-brand-surface transition-all group"
            >
              <Icon className={`w-5 h-5 ${color} group-hover:scale-110 transition-transform`} />
              <span className="text-xs text-brand-muted font-medium text-center">{label}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Recent Items */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-brand-muted uppercase tracking-wider">Recent Items</h2>
          <Link to="/passwords" className="text-xs text-brand-accent hover:text-brand-accentLight transition-colors flex items-center gap-1">
            View All <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-14 rounded-xl bg-brand-card border border-brand-border animate-pulse" />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <div className="p-10 rounded-2xl bg-brand-card border border-brand-border text-center">
            <KeyRound className="w-8 h-8 text-brand-muted mx-auto mb-3" />
            <p className="text-brand-muted text-sm mb-4">Your vault is empty. Add your first password to get started.</p>
            <Link
              to="/passwords"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-accent text-brand-bg font-semibold text-sm hover:bg-brand-accentLight transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add First Item
            </Link>
          </div>
        ) : (
          <div className="bg-brand-card border border-brand-border rounded-2xl divide-y divide-brand-border overflow-hidden">
            {recent.map((item) => (
              <div key={item.id} className="flex items-center gap-3 px-4 py-3 hover:bg-brand-surface transition-colors">
                <TypeIcon type={item.type} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-brand-text truncate">{item.title}</div>
                  <div className="text-xs text-brand-muted truncate">
                    {item.username || item.cardholderName || item.fullName || item.type}
                  </div>
                </div>
                <div className="text-[11px] text-brand-muted hidden sm:block">
                  {new Date(item.updatedAt).toLocaleDateString()}
                </div>
                <div className="flex items-center gap-1">
                  {item.password && (
                    <button
                      onClick={() => copyToClipboard(item.password!, 'Password')}
                      className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 transition-colors"
                      title="Copy password"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <Link
                    to="/passwords"
                    className="p-1.5 rounded-lg text-brand-muted hover:text-brand-accent hover:bg-brand-accent/10 transition-colors"
                    title="Edit"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

