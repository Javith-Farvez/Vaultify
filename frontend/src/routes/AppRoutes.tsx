import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { HomePage } from '../pages/HomePage';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { VaultPage } from '../pages/VaultPage';
import { LockScreenPage } from '../pages/LockScreenPage';
import { SettingsPage } from '../pages/SettingsPage';
import { SecurityAuditorPage } from '../pages/SecurityAuditorPage';
import { CryptoDemoPage } from '../pages/CryptoDemoPage';
import { useAuthStore } from '../store/useAuthStore';
import { Loading } from '../components/ui/Loading';

export const AppRoutes: React.FC = () => {
  const { isAuthenticated, isVaultUnlocked, isInitializing } = useAuthStore();

  if (isInitializing) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loading size="lg" label="Initializing Vaultify security session..." />
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/crypto-demo" element={<CryptoDemoPage />} />

      {/* Guest-only routes */}
      <Route
        path="/login"
        element={isAuthenticated ? <Navigate to="/vault" replace /> : <LoginPage />}
      />
      <Route
        path="/register"
        element={isAuthenticated ? <Navigate to="/vault" replace /> : <RegisterPage />}
      />

      {/* Protected Vault Route: Render LockScreen if authenticated but vault is locked */}
      <Route
        path="/vault"
        element={
          !isAuthenticated ? (
            <Navigate to="/login" replace />
          ) : !isVaultUnlocked ? (
            <LockScreenPage />
          ) : (
            <VaultPage />
          )
        }
      />

      {/* Protected Settings Route */}
      <Route
        path="/settings"
        element={!isAuthenticated ? <Navigate to="/login" replace /> : <SettingsPage />}
      />

      {/* Protected Security Auditor Route */}
      <Route
        path="/auditor"
        element={
          !isAuthenticated ? (
            <Navigate to="/login" replace />
          ) : !isVaultUnlocked ? (
            <LockScreenPage />
          ) : (
            <SecurityAuditorPage />
          )
        }
      />

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};
