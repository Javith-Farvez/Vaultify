import { describe, expect, it, vi } from 'vitest';
import { MobileApiClient, ApiError } from '../src/services/api';
import { validateApiBaseUrl } from '../src/lib/network/apiUrl';

describe('Mobile <-> Backend API Contract & Production HTTPS Compatibility', () => {
  it('enforces HTTPS for public production hosts and blocks loopback/cleartext misuse', () => {
    expect(validateApiBaseUrl('https://api.vaultify.example/api', { platformOS: 'android' })).toBe(
      'https://api.vaultify.example/api'
    );
    expect(() =>
      validateApiBaseUrl('http://api.vaultify.example/api', { platformOS: 'android' })
    ).toThrow(/HTTPS is required/);
    expect(() =>
      validateApiBaseUrl('http://localhost:5000/api', { platformOS: 'android' })
    ).toThrow(/cannot reach your PC using localhost/);
  });

  it('parses Process 2 2FA setup/enable/disable and vault update responses cleanly', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/2fa/setup')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              secret: 'JBSWY3DPEHPK3PXP',
              otpAuthUrl: 'otpauth://totp/Vaultify:dummy@vaultify.test?secret=JBSWY3DPEHPK3PXP',
              otpauthUrl: 'otpauth://totp/Vaultify:dummy@vaultify.test?secret=JBSWY3DPEHPK3PXP',
              qrCodeDataUrl: 'data:image/png;base64,AAA=',
              qrDataUrl: 'data:image/png;base64,AAA=',
              recoveryCodes: ['AAAA-BBBB'],
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/auth/2fa/enable')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              success: true,
              enabled: true,
              message: 'Two-Factor Authentication is now active',
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/2fa/disable')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              success: true,
              enabled: false,
              message: 'Two-Factor Authentication has been disabled',
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/vault')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'v-1',
              version: 2,
              updatedAt: '2026-12-14T00:00:00.000Z',
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 });
    });

    const client = new MobileApiClient(fetchMock as typeof fetch);

    const setup = await client.setup2FA('https://api.vaultify.example/api', 'tok-1');
    expect(setup.otpauthUrl).toContain('otpauth://totp/Vaultify:');
    expect(setup.qrDataUrl).toContain('data:image/png;base64,');
    expect(setup.recoveryCodes).toEqual(['AAAA-BBBB']);

    const enabled = await client.enable2FA('https://api.vaultify.example/api', 'tok-1', '123456');
    expect(enabled.enabled).toBe(true);

    const disabled = await client.disable2FA('https://api.vaultify.example/api', 'tok-1', '123456');
    expect(disabled.enabled).toBe(false);

    const updatedVault = await client.updateVault('https://api.vaultify.example/api', 'tok-1', 1, {
      version: 1,
      encryption: { algorithm: 'AES-256-GCM', iv: 'AAAA', ciphertext: 'BBBB' },
    });
    expect(updatedVault.version).toBe(2);
    expect(updatedVault.id).toBe('v-1');
  });

  it('surfaces backend 503 DATABASE_UNAVAILABLE health checks cleanly', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          success: false,
          message: 'Vaultify API is running, but database is unavailable',
          version: '1.0.0',
          database: 'unavailable',
        }),
        { status: 503 }
      );
    });

    const client = new MobileApiClient(fetchMock as typeof fetch);
    await expect(client.checkHealth('https://api.vaultify.example/api')).rejects.toThrow(ApiError);
  });
});

