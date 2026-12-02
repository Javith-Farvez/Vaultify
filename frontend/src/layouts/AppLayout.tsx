import React, { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Shield,
  Lock,
  Unlock,
  KeyRound,
  LogOut,
  Settings,
  Github,
  Terminal,
  Activity,
  Layers,
} from 'lucide-react';
import { ToastContainer } from '../components/ui/Toast';
import { useAuthStore } from '../store/useAuthStore';

interface AppLayoutProps {
  children: React.ReactNode;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
  const navigate = useNavigate();
  const { isAuthenticated, isVaultUnlocked, lockVault, logout, initAuth } = useAuthStore();

  useEffect(() => {
    initAuth();
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex flex-col bg-vault-950 text-slate-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 w-full border-b border-vault-800/80 bg-vault-950/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 shadow-glow-cyan">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold tracking-tight text-white text-lg">VAULTIFY</span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                  Zero-Knowledge
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Your Secrets. Your Keys. Your Control.
              </p>
            </div>
          </Link>

          {/* Navigation Controls */}
          <div className="flex items-center gap-3 text-xs">
            {isAuthenticated ? (
              <>
                <Link
                  to="/vault"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-vault-900 hover:bg-vault-800 text-slate-200 border border-vault-850 transition-colors font-medium"
                >
                  <KeyRound className="w-3.5 h-3.5 text-cyan-400" />
                  <span>My Vault</span>
                </Link>

                <Link
                  to="/settings"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-vault-900 hover:bg-vault-800 text-slate-200 border border-vault-850 transition-colors font-medium"
                  title="Settings"
                >
                  <Settings className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden sm:inline">Settings</span>
                </Link>

                {/* Vault State Pill */}
                {isVaultUnlocked ? (
                  <button
                    onClick={lockVault}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-medium hover:bg-emerald-500/20 transition-colors"
                    title="Click to manually purge in-memory keys"
                  >
                    <Unlock className="w-3 h-3 text-emerald-400" />
                    <span className="hidden md:inline">Unlocked</span>
                  </button>
                ) : (
                  <Link
                    to="/vault"
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 font-medium hover:bg-amber-500/20 transition-colors"
                  >
                    <Lock className="w-3 h-3 text-amber-400" />
                    <span>Locked</span>
                  </Link>
                )}

                <button
                  onClick={handleLogout}
                  className="p-2 rounded-lg bg-vault-900 hover:bg-red-500/15 text-slate-400 hover:text-red-400 border border-vault-850 transition-colors"
                  title="Log Out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-3.5 py-1.5 rounded-lg text-slate-300 hover:text-white transition-colors font-medium"
                >
                  Log In
                </Link>
                <Link
                  to="/register"
                  className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold transition-all shadow-glow-cyan"
                >
                  Create Vault
                </Link>
              </>
            )}

            {import.meta.env.DEV && (
              <Link
                to="/crypto-demo"
                className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-vault-900 hover:bg-vault-850 text-slate-400 hover:text-cyan-400 border border-vault-800 transition-colors"
                title="Crypto Playground"
              >
                <Layers className="w-3.5 h-3.5" />
              </Link>
            )}

            <a
              href="https://github.com"
              target="_blank"
              rel="noreferrer"
              className="p-2 rounded-lg bg-vault-900 hover:bg-vault-800 text-slate-400 hover:text-slate-100 border border-vault-800 transition-colors hidden sm:block"
              aria-label="GitHub Repository"
            >
              <Github className="w-4 h-4" />
            </a>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {children}
      </main>

      {/* Global Toast Container */}
      <ToastContainer />

      {/* Security Status Footer */}
      <footer className="border-t border-vault-800/60 bg-vault-900/50 py-5 text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-cyan-400" />
            <span>End-to-End Client Encrypted (AES-256-GCM • PBKDF2 • Zero-Knowledge)</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
              API Status: Operational
            </span>
            <span className="flex items-center gap-1.5 text-slate-500">
              <Terminal className="w-3.5 h-3.5" />
              v1.0.0
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
