import React, { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppRoutes } from './routes/AppRoutes';
import { useAuthStore } from './store/useAuthStore';
import { ephemeralKeyManager } from './lib/crypto';

export const App: React.FC = () => {
  const { initAuth } = useAuthStore();

  useEffect(() => {
    const savedTimeout = localStorage.getItem('vaultify_autolock_minutes');
    if (savedTimeout) {
      const mins = Number(savedTimeout);
      if (mins > 0) {
        ephemeralKeyManager.setAutoLockMinutes(mins);
      }
    }
    initAuth();
  }, [initAuth]);

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </MotionConfig>
    </ErrorBoundary>
  );
};

export default App;
