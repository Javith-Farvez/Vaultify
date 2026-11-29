import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MotionConfig, MotionGlobalConfig } from 'framer-motion';
import { HomePage } from '../pages/HomePage';
import { GeneratorPage } from '../pages/GeneratorPage';
import { DashboardPage } from '../pages/DashboardPage';
import { PasswordsPage } from '../pages/PasswordsPage';
import { useVaultStore } from '../store/useVaultStore';
import { useAuthStore } from '../store/useAuthStore';

// Mock IntersectionObserver for Framer Motion whileInView in jsdom
class MockIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  MotionGlobalConfig.skipAnimations = true;
  (globalThis as any).IntersectionObserver = MockIntersectionObserver;
  useAuthStore.setState({
    user: { id: 'u1', name: 'Alice Tester', email: 'alice@vaultify.local' },
    isAuthenticated: true,
    isVaultUnlocked: true,
    isInitializing: false,
  });
  useVaultStore.setState({
    items: [
      {
        id: '1',
        type: 'login',
        title: 'GitHub',
        username: 'alice',
        password: 'SuperStrong#Password2026!',
        url: 'https://github.com',
        favorite: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: '2',
        type: 'note',
        title: 'Recovery Info',
        notes: 'Encrypted backup note',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    isLoading: false,
    isSyncing: false,
    loadAndDecryptVault: vi.fn().mockResolvedValue(undefined),
  });
});

afterEach(() => {
  cleanup();
});

const wrap = (ui: React.ReactElement) =>
  render(
    <MotionConfig reducedMotion="always">
      <MemoryRouter>{ui}</MemoryRouter>
    </MotionConfig>
  );

describe('Phase 5 Frontend Pages', () => {
  it('renders HomePage hero and CTA', () => {
    wrap(<HomePage />);
    expect(screen.getByText(/Your Digital Life\./i)).toBeTruthy();
    expect(screen.getByText(/One Secure Vault\./i)).toBeTruthy();
    expect(screen.getByText(/Get Started Free/i)).toBeTruthy();
  });

  it('renders GeneratorPage and regenerates a password', () => {
    wrap(<GeneratorPage />);
    expect(screen.getByText('Password Generator')).toBeTruthy();
    const regenBtn = screen.getByText('Generate New Password');
    fireEvent.click(regenBtn);
    expect(screen.getByText('Recent Passwords')).toBeTruthy();
  });

  it('renders DashboardPage with real vault stats', () => {
    wrap(<DashboardPage />);
    expect(screen.getByText(/Welcome back,/i)).toBeTruthy();
    expect(screen.getByText('Total Passwords')).toBeTruthy();
    expect(screen.getByText('GitHub')).toBeTruthy();
  });

  it('renders PasswordsPage and filters items by search', async () => {
    wrap(<PasswordsPage />);
    expect(screen.getByText('GitHub')).toBeTruthy();
    expect(screen.getByText('Recovery Info')).toBeTruthy();

    const searchInput = screen.getByPlaceholderText('Search vault...');
    fireEvent.change(searchInput, { target: { value: 'GitHub' } });

    expect(screen.getByText('1 item')).toBeTruthy();
    expect(screen.getByText('GitHub')).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText('Recovery Info')).toBeNull();
    });
  });
});

afterEach(() => {
  cleanup();
});

