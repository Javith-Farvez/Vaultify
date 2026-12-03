import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { HomePage } from '../pages/HomePage';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { LockScreenPage } from '../pages/LockScreenPage';
import { PublicLayout } from '../layouts/PublicLayout';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { useAuthStore } from '../store/useAuthStore';
import { Loading } from '../components/ui/Loading';

const DashboardPage = lazy(() => import('../pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const PasswordsPage = lazy(() => import('../pages/PasswordsPage').then((m) => ({ default: m.PasswordsPage })));
const FavoritesPage = lazy(() => import('../pages/FavoritesPage').then((m) => ({ default: m.FavoritesPage })));
const GeneratorPage = lazy(() => import('../pages/GeneratorPage').then((m) => ({ default: m.GeneratorPage })));
const NotesPage = lazy(() => import('../pages/NotesPage').then((m) => ({ default: m.NotesPage })));
const IdentitiesPage = lazy(() => import('../pages/IdentitiesPage').then((m) => ({ default: m.IdentitiesPage })));
const CardsPage = lazy(() => import('../pages/CardsPage').then((m) => ({ default: m.CardsPage })));
const SharedPage = lazy(() => import('../pages/SharedPage').then((m) => ({ default: m.SharedPage })));
const EmergencyAccessPage = lazy(() => import('../pages/EmergencyAccessPage').then((m) => ({ default: m.EmergencyAccessPage })));
const SecurityDashboard = lazy(() => import('../pages/security/SecurityDashboard').then((m) => ({ default: m.SecurityDashboard })));
const BreachReport = lazy(() => import('../pages/security/BreachReport').then((m) => ({ default: m.BreachReport })));
const SecurityActivity = lazy(() => import('../pages/security/SecurityActivity').then((m) => ({ default: m.SecurityActivity })));
const SettingsPage = lazy(() => import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const CryptoDemoPage = lazy(() => import('../pages/CryptoDemoPage').then((m) => ({ default: m.CryptoDemoPage })));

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
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-brand-bg">
          <Loading size="lg" label="Loading secure view..." />
        </div>
      }
    >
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
        path="/shared"
        element={
          <ProtectedRoute>
            <SharedPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/emergency"
        element={
          <ProtectedRoute>
            <EmergencyAccessPage />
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
    </Suspense>
  );
};
