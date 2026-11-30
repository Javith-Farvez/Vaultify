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
} from 'lucide-react';
import { ToastContainer } from '../components/ui/Toast';
import { useAuthStore } from '../store/useAuthStore';
import { useVaultStore } from '../store/useVaultStore';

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
  { label: 'Generator', icon: Zap, to: '/generator' },
  { label: 'Security Center', icon: ShieldCheck, to: '/security' },
  { label: 'Settings', icon: Settings, to: '/settings' },
];

function SidebarNav({
  onClose,
}: { onClose?: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isVaultUnlocked, lockVault, logout, user } = useAuthStore();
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
          const isActive = location.pathname === item.to;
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

        {/* Lock/Unlock */}
        {isVaultUnlocked ? (
          <button
            onClick={() => { lockVault(); onClose?.(); }}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-brand-muted hover:bg-brand-card hover:text-brand-text transition-all"
          >
            <Unlock className="w-4 h-4 text-brand-accent" />
            <span>Lock Vault</span>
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
  const location = useLocation();

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex bg-brand-bg text-brand-text">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 h-screen sticky top-0">
        <SidebarNav />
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
              <SidebarNav onClose={() => setMobileOpen(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Header */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 h-14 border-b border-brand-border bg-brand-surface/80 backdrop-blur-md">
          <button
            onClick={() => setMobileOpen(true)}
            className="p-2 rounded-lg text-brand-muted hover:text-brand-text transition-colors"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-brand-accent" />
            <span className="font-display font-bold text-brand-text text-sm">VAULTIFY</span>
          </div>
          <div className="w-9" /> {/* spacer */}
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

