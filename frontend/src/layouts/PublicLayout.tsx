import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { ToastContainer } from '../components/ui/Toast';
import { useAuthStore } from '../store/useAuthStore';

interface PublicLayoutProps {
  children: React.ReactNode;
}

export const PublicLayout: React.FC<PublicLayoutProps> = ({ children }) => {
  const { isAuthenticated } = useAuthStore();
  const location = useLocation();
  const isHome = location.pathname === '/';

  return (
    <div className="min-h-screen flex flex-col bg-brand-bg text-brand-text">
      {/* Top Nav */}
      {!isHome && (
        <header className="sticky top-0 z-40 border-b border-brand-border bg-brand-bg/80 backdrop-blur-md">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-brand-accent/15 border border-brand-accent/30 shadow-glow-brand">
                <Shield className="w-5 h-5 text-brand-accent" />
              </div>
              <span className="font-display font-bold text-brand-text tracking-tight text-lg">VAULTIFY</span>
            </Link>
            <div className="flex items-center gap-3 text-sm">
              {isAuthenticated ? (
                <Link
                  to="/dashboard"
                  className="px-4 py-2 rounded-xl bg-brand-accent text-brand-bg font-semibold hover:bg-brand-accentLight transition-colors"
                >
                  Open Vault
                </Link>
              ) : (
                <>
                  <Link to="/login" className="px-4 py-2 rounded-xl text-brand-muted hover:text-brand-text transition-colors font-medium">
                    Log In
                  </Link>
                  <Link
                    to="/register"
                    className="px-4 py-2 rounded-xl bg-brand-accent text-brand-bg font-semibold hover:bg-brand-accentLight transition-colors shadow-glow-brand"
                  >
                    Get Started
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>
      )}

      <main className="flex-1">{children}</main>

      <ToastContainer />
    </div>
  );
};

