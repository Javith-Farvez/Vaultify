import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Shield,
  LayoutDashboard,
  KeyRound,
  StickyNote,
  CreditCard,
  UserCircle,
  Zap,
  ShieldCheck,
  Settings,
  Lock,
  Unlock,
  LogOut,
  Menu,
  X,
  ChevronRight,
  RefreshCw,
  Star,
  Cloud,
  CloudOff,
  AlertTriangle,
  Bell,
  Clock,
  CheckCheck,
  Share2,
  UserCheck,
} from 'lucide-react';
import { ToastContainer } from '../components/ui/Toast';
import { useAuthStore } from '../store/useAuthStore';
import { useVaultStore } from '../store/useVaultStore';
import { useNotificationStore } from '../store/useNotificationStore';
import { useAutoLock } from '../hooks/useAutoLock';
import { analyzePasswordHealth } from '../lib/security/passwordHealth';
import { api } from '../services/api';

interface NavItem {
  label: string;
  icon: React.ElementType;
  to: string;
  badge?: number;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', icon: LayoutDashboard, to: '/dashboard' },
  { label: 'Passwords', icon: KeyRound, to: '/passwords' },
  { label: 'Favorites', icon: Star, to: '/favorites' },
  { label: 'Secure Notes', icon: StickyNote, to: '/notes' },
  { label: 'Credit Cards', icon: CreditCard, to: '/cards' },
  { label: 'Identities', icon: UserCircle, to: '/identities' },
  { label: 'Shared', icon: Share2, to: '/shared' },
  { label: 'Emergency', icon: UserCheck, to: '/emergency' },
  { label: 'Generator', icon: Zap, to: '/generator' },
  { label: 'Security Center', icon: ShieldCheck, to: '/security' },
  { label: 'Settings', icon: Settings, to: '/settings' },
];

function SidebarNav({
  onClose,
  formattedCountdown,
  onLockNow,
}: {
  onClose?: () => void;
  formattedCountdown: string;
  onLockNow: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isVaultUnlocked, logout, user } = useAuthStore();
  const {
    syncStatus,
    vaultVersion,
    retrySync,
    resolveConflictUseRemote,
    resolveConflictForceLocal,
  } = useVaultStore();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex flex-col h-full bg-brand-surface border-r border-brand-border">
      {/* Logo */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-brand-border">
        <Link to="/dashboard" className="flex items-center gap-3" onClick={onClose}>
          <div className="p-2 rounded-xl bg-brand-accent/15 border border-brand-accent/30 shadow-glow-brand">
            <Shield className="w-5 h-5 text-brand-accent" />
          </div>
          <div>
            <span className="font-display font-bold text-brand-text tracking-tight">VAULTIFY</span>
            <div className="text-[10px] text-brand-muted">Zero-Knowledge</div>
          </div>
        </Link>
        {onClose && (
          <button onClick={onClose} className="p-1.5 rounded-lg text-brand-muted hover:text-brand-text transition-colors">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const isActive =
            location.pathname === item.to ||
            (item.to === '/security' && location.pathname.startsWith('/security'));
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={onClose}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all group ${isActive
                  ? 'bg-brand-accent/15 text-brand-accent border border-brand-accent/20'
                  : 'text-brand-muted hover:bg-brand-card hover:text-brand-text'
                }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-brand-accent' : 'text-brand-muted group-hover:text-brand-text'}`} />
              <span className="flex-1">{item.label}</span>
              {isActive && <ChevronRight className="w-3 h-3 text-brand-accent/60" />}
              {item.badge != null && item.badge > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-brand-danger/20 text-brand-danger font-semibold">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Cloud Sync Status */}
      <div className="px-4 py-2.5 border-t border-brand-border text-xs space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {syncStatus === 'syncing' && (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-brand-accent shrink-0" />
                <span className="text-brand-muted truncate">Syncing…</span>
              </>
            )}
            {syncStatus === 'synced' && (
              <>
                <Cloud className="w-3.5 h-3.5 text-brand-accent shrink-0" />
                <span className="text-brand-accent font-medium truncate">Synced · v{vaultVersion}</span>
              </>
            )}
            {syncStatus === 'offline' && (
              <>
                <CloudOff className="w-3.5 h-3.5 text-brand-warning shrink-0" />
                <span className="text-brand-warning font-medium truncate">Offline</span>
              </>
            )}
            {syncStatus === 'failed' && (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span className="text-red-400 font-medium truncate">Sync failed</span>
              </>
            )}
            {syncStatus === 'conflict' && (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-brand-warning shrink-0" />
                <span className="text-brand-warning font-medium truncate">Conflict detected</span>
              </>
            )}
          </div>
          {(syncStatus === 'failed' || syncStatus === 'offline') && (
            <button
              onClick={() => retrySync().catch(() => {})}
              className="text-[11px] text-brand-accent hover:underline shrink-0"
            >
              Retry
            </button>
          )}
        </div>
        {syncStatus === 'conflict' && (
          <div className="flex gap-1.5 pt-1">
            <button
              onClick={() => resolveConflictUseRemote().catch(() => {})}
              className="flex-1 py-1 px-2 rounded bg-brand-card border border-brand-border text-[10px] text-brand-muted hover:text-brand-text"
            >
              Use Remote
            </button>
            <button
              onClick={() => resolveConflictForceLocal().catch(() => {})}
              className="flex-1 py-1 px-2 rounded bg-brand-accent/15 border border-brand-accent/30 text-[10px] text-brand-accent"
            >
              Keep Local
            </button>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="px-3 pb-4 space-y-1 border-t border-brand-border pt-3">
        {/* User info */}
        {user && (
          <div className="px-3 py-2 mb-2">
            <div className="text-xs font-medium text-brand-text truncate">{user.name}</div>
            <div className="text-[11px] text-brand-muted truncate">{user.email}</div>
          </div>
        )}

        {/* Lock/Unlock with Inactivity Countdown */}
        {isVaultUnlocked ? (
          <button
            onClick={() => { onLockNow(); onClose?.(); }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-brand-muted hover:bg-brand-card hover:text-brand-text transition-all"
            title="Lock vault immediately and clear in-memory data"
          >
            <span className="flex items-center gap-3">
              <Unlock className="w-4 h-4 text-brand-accent" />
              <span>Lock Vault</span>
            </span>
            <span className="text-[11px] font-mono text-brand-muted flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {formattedCountdown}
            </span>
          </button>
        ) : (
          <Link
            to="/vault"
            onClick={onClose}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-brand-warning hover:bg-brand-card transition-all"
          >
            <Lock className="w-4 h-4" />
            <span>Vault Locked</span>
          </Link>
        )}

        {/* Logout */}
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-brand-muted hover:bg-red-500/10 hover:text-red-400 transition-all"
        >
          <LogOut className="w-4 h-4" />
          <span>Log Out</span>
        </button>
      </div>
    </div>
  );
}

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({ children }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const location = useLocation();
  const { user, isVaultUnlocked } = useAuthStore();
  const { items } = useVaultStore();
  const { notifications, addNotification, setPreferences, markAsRead, markAllAsRead } = useNotificationStore();
  const { formattedCountdown, lockNow } = useAutoLock();

  const unreadCount = notifications.filter((n) => !n.read).length;

  // Hydrate notification preferences and ingest recent non-secret security events
  useEffect(() => {
    if (!user) return;
    api.user
      .getNotificationPreferences?.()
      .then((res) => {
        if (res.data) setPreferences(res.data);
      })
      .catch(() => {});

    api.security
      .getEvents?.()
      .then((res) => {
        const recent = (res.data || []).slice(0, 8);
        for (const ev of recent) {
          if (ev.eventType === 'AUTH_LOGIN_SUCCESS') {
            addNotification({
              dedupeKey: `ev-${ev.id}`,
              type: 'new_login',
              title: 'New Sign-In Recorded',
              message: `Authenticated session recorded at ${new Date(ev.timestamp).toLocaleString()}.`,
              severity: 'info',
            });
          } else if (ev.eventType === 'SHARE_RECEIVED') {
            addNotification({
              dedupeKey: `ev-${ev.id}`,
              type: 'share_event',
              title: 'Encrypted Credential Shared With You',
              message: 'A Vaultify user shared an encrypted credential with your account.',
              severity: 'info',
            });
          } else if (ev.eventType === 'EMERGENCY_ACCESS_REQUESTED') {
            addNotification({
              dedupeKey: `ev-${ev.id}`,
              type: 'emergency_access',
              title: 'Emergency Access Requested',
              message: 'A trusted contact requested emergency vault access. Review immediately.',
              severity: 'critical',
            });
          } else if (
            ev.eventType === 'TWO_FACTOR_ENABLED' ||
            ev.eventType === 'TWO_FACTOR_DISABLED'
          ) {
            addNotification({
              dedupeKey: `ev-${ev.id}`,
              type: 'two_factor_changed',
              title: 'Two-Factor Authentication Updated',
              message: `2FA security state changed (${ev.eventType.toLowerCase().replace(/_/g, ' ')}).`,
              severity: ev.eventType === 'TWO_FACTOR_DISABLED' ? 'warning' : 'info',
            });
          }
        }
      })
      .catch(() => {});
  }, [user, addNotification, setPreferences]);

  // Emit non-secret security notifications when vault is unlocked or 2FA is off
  useEffect(() => {
    if (user && user.twoFactorEnabled === false) {
      addNotification({
        dedupeKey: '2fa-disabled',
        type: 'two_factor_disabled',
        title: 'Two-Factor Authentication Disabled',
        message: 'Enable TOTP 2FA in Settings to protect your account against credential compromise.',
        severity: 'warning',
      });
    }
  }, [user, addNotification]);

  useEffect(() => {
    if (!isVaultUnlocked || items.length === 0) return;
    const health = analyzePasswordHealth(items);
    if (health.weakPasswords.length > 0) {
      addNotification({
        dedupeKey: `weak-${health.weakPasswords.length}`,
        type: 'weak_password',
        title: 'Weak Passwords Detected',
        message: `${health.weakPasswords.length} vault entry(ies) have weak passwords. Review in Security Center.`,
        severity: 'warning',
      });
    }
    if (health.reusedGroups.length > 0) {
      addNotification({
        dedupeKey: `reused-${health.reusedGroups.length}`,
        type: 'reused_password',
        title: 'Reused Passwords Detected',
        message: `${health.reusedGroups.length} password group(s) are shared across multiple accounts.`,
        severity: 'critical',
      });
    }
  }, [isVaultUnlocked, items, addNotification]);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex bg-brand-bg text-brand-text">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 h-screen sticky top-0">
        <SidebarNav formattedCountdown={formattedCountdown} onLockNow={() => lockNow('manual')} />
      </aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            {/* Backdrop */}
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
            />
            {/* Drawer */}
            <motion.aside
              key="drawer"
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              className="fixed inset-y-0 left-0 z-50 w-72 lg:hidden"
            >
              <SidebarNav
                onClose={() => setMobileOpen(false)}
                formattedCountdown={formattedCountdown}
                onLockNow={() => lockNow('manual')}
              />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between px-4 sm:px-6 h-14 border-b border-brand-border bg-brand-surface/80 backdrop-blur-md">
          <div className="flex items-center gap-2 lg:hidden">
            <button
              onClick={() => setMobileOpen(true)}
              className="p-2 rounded-lg text-brand-muted hover:text-brand-text transition-colors"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Shield className="w-4 h-4 text-brand-accent" />
            <span className="font-display font-bold text-brand-text text-sm">VAULTIFY</span>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-xs text-brand-muted">
            <Shield className="w-3.5 h-3.5 text-brand-accent" />
            <span>Zero-Knowledge Session Active</span>
          </div>

          <div className="flex items-center gap-3 relative">
            {isVaultUnlocked && (
              <button
                onClick={() => lockNow('manual')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-brand-card border border-brand-border text-xs text-brand-muted hover:border-brand-accent/40 hover:text-brand-text transition-colors"
                title="Auto-lock countdown (click to lock now)"
              >
                <Clock className="w-3.5 h-3.5 text-brand-accent" />
                <span className="font-mono">{formattedCountdown}</span>
              </button>
            )}

            {/* Security Notifications Bell */}
            <button
              onClick={() => setNotifOpen((v) => !v)}
              className="relative p-2 rounded-lg bg-brand-card border border-brand-border text-brand-muted hover:text-brand-text transition-colors"
              aria-label="Security notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-brand-accent text-brand-bg text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <AnimatePresence>
              {notifOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  className="absolute right-0 top-11 w-80 bg-brand-card border border-brand-border rounded-2xl shadow-card-hover p-3 z-50"
                >
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-brand-border">
                    <span className="text-xs font-semibold text-brand-text">
                      Security Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        onClick={markAllAsRead}
                        className="text-[11px] text-brand-accent hover:underline flex items-center gap-1"
                      >
                        <CheckCheck className="w-3 h-3" /> Mark all read
                      </button>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-brand-muted py-4 text-center">
                      No security notifications.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => markAsRead(n.id)}
                          className={`w-full text-left p-2.5 rounded-xl border transition-colors ${
                            n.read
                              ? 'bg-brand-surface/50 border-brand-border opacity-70'
                              : 'bg-brand-surface border-brand-accent/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-brand-text">{n.title}</span>
                            {!n.read && <span className="w-2 h-2 rounded-full bg-brand-accent shrink-0" />}
                          </div>
                          <p className="text-[11px] text-brand-muted mt-0.5">{n.message}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full"
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Global Toast */}
      <ToastContainer />
    </div>
  );
};

