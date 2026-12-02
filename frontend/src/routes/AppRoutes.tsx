import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { HomePage } from '../pages/HomePage';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { LockScreenPage } from '../pages/LockScreenPage';
import { DashboardPage } from '../pages/DashboardPage';
import { PasswordsPage } from '../pages/PasswordsPage';
import { FavoritesPage } from '../pages/FavoritesPage';
import { GeneratorPage } from '../pages/GeneratorPage';
import { NotesPage } from '../pages/NotesPage';
import { IdentitiesPage } from '../pages/IdentitiesPage';
import { CardsPage } from '../pages/CardsPage';
import { SecurityDashboard } from '../pages/security/SecurityDashboard';
import { BreachReport } from '../pages/security/BreachReport';
import { SecurityActivity } from '../pages/security/SecurityActivity';
import { SettingsPage } from '../pages/SettingsPage';
import { CryptoDemoPage } from '../pages/CryptoDemoPage';
import { PublicLayout } from '../layouts/PublicLayout';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { useAuthStore } from '../store/useAuthStore';
import { Loading } from '../components/ui/Loading';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireUnlocked?: boolean;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  requireUnlocked = true,
}) => {
  const { isAuthenticated, isVaultUnlocked } = useAuthStore();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (requireUnlocked && !isVaultUnlocked) {
    return (
      <PublicLayout>
        <LockScreenPage />
      </PublicLayout>
    );
  }

  return <DashboardLayout>{children}</DashboardLayout>;
};

export const AppRoutes: React.FC = () => {
  const { isAuthenticated, isInitializing } = useAuthStore();

  if (isInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-brand-bg">
        <Loading size="lg" label="Initializing Vaultify security session..." />
      </div>
    );
  }

  return (
    <Routes>
      {/* Public routes */}
      <Route
        path="/"
        element={
          <PublicLayout>
            <HomePage />
          </PublicLayout>
        }
      />
      {import.meta.env.DEV && (
        <Route
          path="/crypto-demo"
          element={
            <PublicLayout>
              <CryptoDemoPage />
            </PublicLayout>
          }
        />
      )}

      {/* Guest-only auth routes */}
      <Route
        path="/login"
        element={
          isAuthenticated ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <PublicLayout>
              <LoginPage />
            </PublicLayout>
          )
        }
      />
      <Route
        path="/register"
        element={
          isAuthenticated ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <PublicLayout>
              <RegisterPage />
            </PublicLayout>
          )
        }
      />

      {/* Protected Dashboard & Vault Routes */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/passwords"
        element={
          <ProtectedRoute>
            <PasswordsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/favorites"
        element={
          <ProtectedRoute>
            <FavoritesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/generator"
        element={
          <ProtectedRoute>
            <GeneratorPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/notes"
        element={
          <ProtectedRoute>
            <NotesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/identities"
        element={
          <ProtectedRoute>
            <IdentitiesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/cards"
        element={
          <ProtectedRoute>
            <CardsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/security"
        element={
          <ProtectedRoute>
            <SecurityDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/security/breach"
        element={
          <ProtectedRoute>
            <BreachReport />
          </ProtectedRoute>
        }
      />
      <Route
        path="/security/activity"
        element={
          <ProtectedRoute>
            <SecurityActivity />
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute requireUnlocked={false}>
            <SettingsPage />
          </ProtectedRoute>
        }
      />

      {/* Legacy route aliases */}
      <Route path="/vault" element={<Navigate to="/dashboard" replace />} />
      <Route path="/auditor" element={<Navigate to="/security" replace />} />

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};
