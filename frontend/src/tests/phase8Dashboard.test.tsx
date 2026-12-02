import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MotionGlobalConfig } from 'framer-motion';
import { MemoryRouter } from 'react-router-dom';
import { SecurityScoreCard } from '../components/security/SecurityScoreCard';
import { PasswordHealthChart } from '../components/security/PasswordHealthChart';
import { PasswordReuseChart } from '../components/security/PasswordReuseChart';
import { BreachExposureChart } from '../components/security/BreachExposureChart';
import { SecurityActivityTimeline } from '../components/security/SecurityActivityTimeline';
import { SessionOverview } from '../components/security/SessionOverview';
import { RawEncryptedDataModal } from '../components/security/RawEncryptedDataModal';
import { SecurityRecommendationCard } from '../components/security/SecurityRecommendationCard';
import { analyzePasswordHealth } from '../lib/security/passwordHealth';
import { calculateSecurityScore } from '../lib/security/securityScore';
import { api } from '../services/api';
import { VaultItem } from '../types';

beforeEach(() => {
  MotionGlobalConfig.skipAnimations = true;
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as any;
  vi.restoreAllMocks();
});

afterEach(() => {
  cleanup();
});

const sampleItems: VaultItem[] = [
  {
    id: '1',
    type: 'login',
    title: 'GitHub',
    username: 'alice',
    password: 'StrongUnique#Password2026!',
    url: 'https://github.com',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: '2',
    type: 'login',
    title: 'Old Forum',
    username: 'alice',
    password: 'password',
    url: 'https://forum.example.com',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: '3',
    type: 'login',
    title: 'Blog',
    username: 'alice',
    password: 'password',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

describe('Phase 8 – Security Dashboard & Raw Data Viewer Tests', () => {
  it('1. Security score card renders real score and grade breakdown', () => {
    const health = analyzePasswordHealth(sampleItems);
    const scoreResult = calculateSecurityScore(health, {
      exposedCount: 1,
      twoFactorEnabled: false,
    });

    render(<SecurityScoreCard scoreResult={scoreResult} />);
    expect(screen.getByText(String(scoreResult.score))).toBeTruthy();
    expect(screen.getByText(scoreResult.grade)).toBeTruthy();
    expect(screen.getByText(/Weak Passwords/i)).toBeTruthy();
    expect(screen.getByText(/Two-Factor Authentication/i)).toBeTruthy();
  });

  it('2. Password health & reuse charts compute real statistics and handle empty vaults', () => {
    const health = analyzePasswordHealth(sampleItems);
    render(
      <>
        <PasswordHealthChart health={health} items={sampleItems} />
        <PasswordReuseChart health={health} items={sampleItems} />
      </>
    );
    expect(screen.getByText('Password Strength Distribution')).toBeTruthy();
    expect(screen.getByText('Password Reuse Analysis')).toBeTruthy();

    const emptyHealth = analyzePasswordHealth([]);
    render(<PasswordHealthChart health={emptyHealth} items={[]} />);
    expect(screen.getByText('No passwords to analyze.')).toBeTruthy();
  });

  it('3. BreachExposureChart warns that unchecked passwords are not confirmed safe', () => {
    render(<BreachExposureChart breachSummary={null} items={sampleItems} />);
    expect(screen.getByText(/confirmed safe/i)).toBeTruthy();
  });

  it('4. SecurityRecommendationCard renders priority recommendation without leaking secrets', () => {
    const health = analyzePasswordHealth(sampleItems);
    const rec = health.recommendations[0];
    render(
      <MemoryRouter>
        <SecurityRecommendationCard recommendation={rec} />
      </MemoryRouter>
    );
    expect(screen.getByText(rec.issue)).toBeTruthy();
    expect(document.body.textContent).not.toContain('StrongUnique#Password2026!');
  });

  it('5. SecurityActivityTimeline maps real backend UPPER_SNAKE_CASE events and filters cleanly', () => {
    const events = [
      { id: 'e1', eventType: 'AUTH_LOGIN_SUCCESS', timestamp: new Date().toISOString() },
      { id: 'e2', eventType: 'TWO_FACTOR_ENABLED', timestamp: new Date().toISOString() },
      { id: 'e3', eventType: 'VAULT_LOCKED', timestamp: new Date().toISOString() },
    ];
    render(<SecurityActivityTimeline events={events} />);
    expect(screen.getByText('Authentication Succeeded')).toBeTruthy();
    expect(screen.getByText('2FA Enabled')).toBeTruthy();
    expect(screen.getByText('Vault Locked')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '2fa' }));
    expect(screen.getByText('2FA Enabled')).toBeTruthy();
    expect(screen.queryByText('Vault Locked')).toBeNull();
  });

  it('6. SessionOverview lists sessions and invokes revoke callback', async () => {
    const onRevoke = vi.fn().mockResolvedValue(undefined);
    const onRevokeAll = vi.fn().mockResolvedValue(undefined);
    const sessions = [
      {
        id: 's1',
        userAgent: 'Chrome Windows',
        ipAddress: '127.0.0.1',
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        createdAt: new Date().toISOString(),
        isCurrent: true,
      },
      {
        id: 's2',
        userAgent: 'Firefox Linux',
        ipAddress: '10.0.0.2',
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        createdAt: new Date().toISOString(),
        isCurrent: false,
      },
    ];
    render(
      <SessionOverview
        sessions={sessions}
        onRevokeSession={onRevoke}
        onRevokeAllOther={onRevokeAll}
      />
    );
    expect(screen.getByText('Chrome Windows')).toBeTruthy();
    expect(screen.getByText('Firefox Linux')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Revoke session'));
    await waitFor(() => expect(onRevoke).toHaveBeenCalledWith('s2'));
  });

  it('7. RawEncryptedDataModal displays actual backend ciphertext, IV, KDF, Copy & Download', async () => {
    const mockMeta = {
      id: 'v-1',
      userId: 'u-1',
      version: 3,
      encryptedPayload: {
        version: 1,
        kdf: {
          algorithm: 'PBKDF2',
          hash: 'SHA-256',
          iterations: 600000,
          salt: 'cHVibGljLXNhbHQtYmFzZTY0',
        },
        encryption: {
          algorithm: 'AES-256-GCM' as const,
          iv: 'MTIzNDU2Nzg5MDEy',
          ciphertext: 'b3BhcXVlLWNpcGhlcnRleHQtYmxvYg==',
          tag: 'dGFnMTIzNDU2Nzg5MDEyMw==',
        },
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    vi.spyOn(api.vault, 'get').mockResolvedValue({ success: true, data: mockMeta });
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const createObjectURLSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    const revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    render(<RawEncryptedDataModal isOpen={true} onClose={() => {}} />);

    await waitFor(() => {
      expect(screen.getAllByText('AES-256-GCM').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText('MTIzNDU2Nzg5MDEy').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/b3BhcXVlLWNpcGhlcnRleHQtYmxvYg==/).length).toBeGreaterThan(0);
    expect(screen.getByText(/PBKDF2-SHA-256/)).toBeTruthy();
    expect(document.body.textContent).not.toContain('StrongUnique#Password2026!');

    fireEvent.click(screen.getByRole('button', { name: /Copy Encrypted JSON/i }));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /Download Encrypted JSON/i }));
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLSpy).toHaveBeenCalledTimes(1);
  });

  it('8. RawEncryptedDataModal handles API failures gracefully without crashing', async () => {
    vi.spyOn(api.vault, 'get').mockRejectedValue(new Error('Backend unavailable'));
    render(<RawEncryptedDataModal isOpen={true} onClose={() => {}} />);
    await waitFor(() => {
      expect(screen.getByText('Backend unavailable')).toBeTruthy();
    });
  });
});
