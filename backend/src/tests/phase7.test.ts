import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../app.js';
import prisma from '../config/database.js';
import { TotpService } from '../services/totp.service.js';

const app = createApp();

function createTestUserIdentity(prefix: string) {
  const email = `${prefix}_${Date.now()}@vaultify.test`;
  const salt = crypto.randomBytes(32).toString('base64');
  const authProofHash = crypto.randomBytes(32).toString('hex');
  return { name: `Phase7 ${prefix}`, email, authSalt: salt, authProofHash };
}

describe('Phase 7 – Backend 2FA, Recovery, Sessions & Security Audit', () => {
  const user = createTestUserIdentity('p7user');
  let cookie1 = '';
  let cookie2 = '';
  let totpSecret = '';
  let recoveryCodes: string[] = [];

  beforeAll(async () => {
    await request(app).post('/api/auth/register').send({
      name: user.name,
      email: user.email,
      authSalt: user.authSalt,
      authVerifier: user.authProofHash,
    });

    // Login session 1
    const c1 = await request(app).post('/api/auth/challenge').send({ email: user.email });
    const r1 = crypto
      .createHmac('sha256', user.authProofHash)
      .update(c1.body.data.challenge)
      .digest('hex');
    const l1 = await request(app)
      .post('/api/auth/login')
      .set('User-Agent', 'Phase7-Browser-1')
      .send({ email: user.email, challenge: c1.body.data.challenge, clientResponse: r1 });
    cookie1 = l1.headers['set-cookie'][0];

    // Login session 2
    const c2 = await request(app).post('/api/auth/challenge').send({ email: user.email });
    const r2 = crypto
      .createHmac('sha256', user.authProofHash)
      .update(c2.body.data.challenge)
      .digest('hex');
    const l2 = await request(app)
      .post('/api/auth/login')
      .set('User-Agent', 'Phase7-Browser-2')
      .send({ email: user.email, challenge: c2.body.data.challenge, clientResponse: r2 });
    cookie2 = l2.headers['set-cookie'][0];
  });

  afterAll(async () => {
    const dbUser = await prisma.user.findUnique({ where: { email: user.email } });
    if (dbUser) {
      await prisma.securityEvent.deleteMany({ where: { userId: dbUser.id } });
      await prisma.session.deleteMany({ where: { userId: dbUser.id } });
      await prisma.authChallenge.deleteMany({ where: { userId: dbUser.id } });
      await prisma.recoveryCode.deleteMany({ where: { userId: dbUser.id } });
      await prisma.vault.deleteMany({ where: { userId: dbUser.id } });
      await prisma.user.delete({ where: { id: dbUser.id } });
    }
  });

  it('7. Setup TOTP, 8. Generate QR code, 15. Generate 10 recovery codes', async () => {
    const res = await request(app).post('/api/2fa/setup').set('Cookie', cookie1);
    expect(res.status).toBe(200);
    expect(res.body.data.secret).toBeDefined();
    expect(res.body.data.otpAuthUrl).toContain('otpauth://totp/Vaultify:');
    expect(res.body.data.qrCodeDataUrl).toContain('data:image/png;base64,');
    expect(res.body.data.recoveryCodes).toHaveLength(10);

    totpSecret = res.body.data.secret;
    recoveryCodes = res.body.data.recoveryCodes;

    // Verify secret is encrypted at rest in DB (never plaintext)
    const dbUser = await prisma.user.findUnique({ where: { email: user.email } });
    expect(dbUser?.encryptedTotpSecret).toBeTruthy();
    expect(dbUser?.encryptedTotpSecret).not.toBe(totpSecret);
  });

  it('10. Rejects invalid OTP & 11. Rejects expired OTP', async () => {
    const invalidRes = await request(app)
      .post('/api/2fa/verify')
      .set('Cookie', cookie1)
      .send({ code: '000000' });
    expect(invalidRes.status).toBe(400);

    const expiredStep = Math.floor(Date.now() / 1000 / 30) - 5;
    const expiredCode = TotpService.computeCode(totpSecret, expiredStep);
    const expiredRes = await request(app)
      .post('/api/2fa/verify')
      .set('Cookie', cookie1)
      .send({ code: expiredCode });
    expect(expiredRes.status).toBe(400);
  });

  it('9. Valid OTP activates 2FA & 12. OTP replay protection blocks reuse of same step', async () => {
    const currentStep = Math.floor(Date.now() / 1000 / 30);
    const validCode = TotpService.computeCode(totpSecret, currentStep);

    const enableRes = await request(app)
      .post('/api/2fa/verify')
      .set('Cookie', cookie1)
      .send({ code: validCode });
    expect(enableRes.status).toBe(200);

    // Attempt replay of exact same TOTP code in 2-step login
    const chal = await request(app).post('/api/auth/challenge').send({ email: user.email });
    const resp = crypto
      .createHmac('sha256', user.authProofHash)
      .update(chal.body.data.challenge)
      .digest('hex');

    const step1 = await request(app).post('/api/auth/login').send({
      email: user.email,
      challenge: chal.body.data.challenge,
      clientResponse: resp,
    });
    expect(step1.status).toBe(401);
    const twoFactorToken = step1.body.error?.details?.twoFactorToken;
    expect(twoFactorToken).toBeDefined();

    const replayRes = await request(app).post('/api/2fa/verify').send({
      twoFactorToken,
      code: validCode,
    });
    expect(replayRes.status).toBe(401);
  });

  it('16. Verify recovery code in 2-step login & 17. Reject reused recovery code', async () => {
    const chal = await request(app).post('/api/auth/challenge').send({ email: user.email });
    const resp = crypto
      .createHmac('sha256', user.authProofHash)
      .update(chal.body.data.challenge)
      .digest('hex');

    const step1 = await request(app).post('/api/auth/login').send({
      email: user.email,
      challenge: chal.body.data.challenge,
      clientResponse: resp,
    });
    const twoFactorToken = step1.body.error?.details?.twoFactorToken;

    const verifyRes = await request(app).post('/api/2fa/recovery/verify').send({
      twoFactorToken,
      recoveryCode: recoveryCodes[0],
    });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.headers['set-cookie']).toBeDefined();

    // Reuse must fail
    const chal2 = await request(app).post('/api/auth/challenge').send({ email: user.email });
    const resp2 = crypto
      .createHmac('sha256', user.authProofHash)
      .update(chal2.body.data.challenge)
      .digest('hex');
    const step2 = await request(app).post('/api/auth/login').send({
      email: user.email,
      challenge: chal2.body.data.challenge,
      clientResponse: resp2,
    });
    const reuseRes = await request(app).post('/api/2fa/recovery/verify').send({
      twoFactorToken: step2.body.error?.details?.twoFactorToken,
      recoveryCode: recoveryCodes[0],
    });
    expect(reuseRes.status).toBe(401);
  });

  it('18. Regenerate recovery codes invalidates old codes & 14. Reauthentication required', async () => {
    const failRes = await request(app)
      .post('/api/2fa/recovery/regenerate')
      .set('Cookie', cookie1)
      .send({ code: '000000' });
    expect(failRes.status).toBe(401);

    const regenRes = await request(app)
      .post('/api/2fa/recovery/regenerate')
      .set('Cookie', cookie1)
      .send({ code: recoveryCodes[1] });
    expect(regenRes.status).toBe(200);
    expect(regenRes.body.data.recoveryCodes).toHaveLength(10);

    // Old unused code (recoveryCodes[2]) must now be invalid
    const oldCodeRes = await request(app)
      .post('/api/2fa/recovery/verify')
      .set('Cookie', cookie1)
      .send({ recoveryCode: recoveryCodes[2] });
    expect(oldCodeRes.status).toBe(401);

    recoveryCodes = regenRes.body.data.recoveryCodes;
  });

  it('13. Disable 2FA requires reauthentication', async () => {
    const failRes = await request(app)
      .post('/api/2fa/disable')
      .set('Cookie', cookie1)
      .send({ code: '000000' });
    expect(failRes.status).toBe(401);

    const okRes = await request(app)
      .post('/api/2fa/disable')
      .set('Cookie', cookie1)
      .send({ code: recoveryCodes[0] });
    expect(okRes.status).toBe(200);
  });

  it('27. Session revocation (revoke all other sessions) & 28. Unauthorized access', async () => {
    const unauth = await request(app).get('/api/security/sessions');
    expect(unauth.status).toBe(401);

    const before = await request(app).get('/api/security/sessions').set('Cookie', cookie1);
    expect(before.status).toBe(200);
    expect(before.body.data.length).toBeGreaterThanOrEqual(2);

    const revokeAll = await request(app)
      .delete('/api/security/sessions')
      .set('Cookie', cookie1);
    expect(revokeAll.status).toBe(200);
    expect(revokeAll.body.data.revokedCount).toBeGreaterThanOrEqual(1);

    // cookie2 must now be unauthorized
    const checkCookie2 = await request(app).get('/api/auth/me').set('Cookie', cookie2);
    expect(checkCookie2.status).toBe(401);
  });

  it('29. Security event logging & 30. No sensitive information leakage', async () => {
    await request(app)
      .post('/api/security/events/vault-locked')
      .set('Cookie', cookie1)
      .send({ reason: 'auto_lock' });

    const eventsRes = await request(app).get('/api/security/events').set('Cookie', cookie1);
    expect(eventsRes.status).toBe(200);
    const types = eventsRes.body.data.map((e: any) => e.eventType);
    expect(types).toContain('TWO_FACTOR_ENABLED');
    expect(types).toContain('TWO_FACTOR_DISABLED');
    expect(types).toContain('RECOVERY_CODES_REGENERATED');
    expect(types).toContain('ALL_OTHER_SESSIONS_REVOKED');
    expect(types).toContain('VAULT_LOCKED');

    const serialized = JSON.stringify(eventsRes.body.data);
    expect(serialized).not.toContain(totpSecret);
    expect(serialized).not.toContain(user.authProofHash);
    for (const c of recoveryCodes) {
      expect(serialized).not.toContain(c);
    }
  });
});

