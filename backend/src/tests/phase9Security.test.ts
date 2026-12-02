/**
 * Phase 9 – Backend Security & Integration Test Suite
 * Tests: Authentication, Vault CRUD, 2FA, Sessions, API Authorization, Race Conditions, Injection, DB Isolation
 * Runner: Vitest + Supertest against dedicated vaultify_test_db
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import prisma from '../config/database.js';
import { createApp } from '../app.js';
import { TotpService } from '../services/totp.service.js';

const app = createApp();

const createdEmails: string[] = [];

async function registerAndLogin(opts: {
  name: string;
  email: string;
}): Promise<{ cookie: string; userId: string; authProofHash: string; authSalt: string }> {
  createdEmails.push(opts.email);
  const authSalt = crypto.randomBytes(32).toString('base64');
  const authProofHash = crypto.randomBytes(32).toString('hex');

  await request(app).post('/api/auth/register').send({
    name: opts.name,
    email: opts.email,
    authSalt,
    authVerifier: authProofHash,
  });

  const challengeRes = await request(app)
    .post('/api/auth/challenge')
    .send({ email: opts.email });
  const { challenge } = challengeRes.body.data;

  const clientResponse = crypto
    .createHmac('sha256', authProofHash)
    .update(challenge)
    .digest('hex');

  const loginRes = await request(app).post('/api/auth/login').send({
    email: opts.email,
    challenge,
    clientResponse,
  });

  const cookie = loginRes.headers['set-cookie']?.[0] ?? '';
  const userId = loginRes.body.data?.user?.id ?? '';
  return { cookie, userId, authProofHash, authSalt };
}

afterAll(async () => {
  if (createdEmails.length > 0) {
    const users = await prisma.user.findMany({
      where: { email: { in: createdEmails } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    if (ids.length > 0) {
      await prisma.securityEvent.deleteMany({ where: { userId: { in: ids } } });
      await prisma.session.deleteMany({ where: { userId: { in: ids } } });
      await prisma.authChallenge.deleteMany({ where: { userId: { in: ids } } });
      await prisma.recoveryCode.deleteMany({ where: { userId: { in: ids } } });
      await prisma.vault.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
  }
  await prisma.$disconnect();
});

describe('SEC-01: Health & API baseline', () => {
  it('health endpoint returns 200 without secrets', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('password');
    expect(body).not.toContain('DATABASE_URL');
    expect(body).not.toContain('SECRET');
  });

  it('unknown routes return 404 without stack trace', async () => {
    const res = await request(app).get('/api/nonexistent-route-xyz');
    expect(res.status).toBe(404);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('at Object');
    expect(body).not.toContain('node_modules');
  });

  it('malformed JSON returns 400 INVALID_JSON', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Content-Type', 'application/json')
      .send('{invalid json}');
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('INVALID_JSON');
  });
});

describe('SEC-02: Registration security', () => {
  const email = `sec-reg-${Date.now()}@test.local`;

  it('registration requires all fields', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Test' });
    expect(res.status).toBe(400);
  });

  it('registration with valid fields returns user without sensitive data', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Security Test User',
      email,
      authSalt: crypto.randomBytes(32).toString('base64'),
      authVerifier: crypto.randomBytes(32).toString('hex'),
    });
    expect(res.status).toBe(201);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('authVerifier');
    expect(body).not.toContain('authSalt');
    expect(res.body.data?.password).toBeUndefined();
  });

  it('duplicate email registration returns 409 Conflict', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Duplicate',
      email,
      authSalt: crypto.randomBytes(32).toString('base64'),
      authVerifier: crypto.randomBytes(32).toString('hex'),
    });
    expect(res.status).toBe(409);
  });
});

describe('SEC-03: Authentication protocol, enumeration & replay defense', () => {
  const email = `auth-sec-${Date.now()}@test.local`;
  const authSalt = crypto.randomBytes(32).toString('base64');
  const authProofHash = crypto.randomBytes(32).toString('hex');

  beforeAll(async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Auth Test',
      email,
      authSalt,
      authVerifier: authProofHash,
    });
  });

  it('non-existent user challenge returns consistent deterministic synthetic salt (enumeration resistance)', async () => {
    const missingEmail = 'nonexistent-definitely@test.local';
    const res1 = await request(app).post('/api/auth/challenge').send({ email: missingEmail });
    const res2 = await request(app).post('/api/auth/challenge').send({ email: missingEmail });

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(res1.body.data.authSalt).toBeDefined();
    expect(res1.body.data.authSalt).toBe(res2.body.data.authSalt);
    expect(res1.body.data.challenge).not.toBe(res2.body.data.challenge);
  });

  it('login with wrong clientResponse returns 401', async () => {
    const challengeRes = await request(app).post('/api/auth/challenge').send({ email });
    const { challenge } = challengeRes.body.data;

    const res = await request(app).post('/api/auth/login').send({
      email,
      challenge,
      clientResponse: crypto.randomBytes(32).toString('hex'),
    });
    expect(res.status).toBe(401);
  });

  it('concurrent replay of identical challenge only allows ONE login (TOCTOU fix)', async () => {
    const challengeRes = await request(app).post('/api/auth/challenge').send({ email });
    const { challenge } = challengeRes.body.data;
    const clientResponse = crypto
      .createHmac('sha256', authProofHash)
      .update(challenge)
      .digest('hex');

    const [r1, r2] = await Promise.all([
      request(app).post('/api/auth/login').send({ email, challenge, clientResponse }),
      request(app).post('/api/auth/login').send({ email, challenge, clientResponse }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 401]);
  });

  it('expired challenge (> 2 min) is rejected with 401', async () => {
    const challengeRes = await request(app).post('/api/auth/challenge').send({ email });
    const { challenge } = challengeRes.body.data;
    await prisma.authChallenge.update({
      where: { challenge },
      data: { expiresAt: new Date(Date.now() - 10_000) },
    });

    const clientResponse = crypto
      .createHmac('sha256', authProofHash)
      .update(challenge)
      .digest('hex');

    const res = await request(app).post('/api/auth/login').send({
      email,
      challenge,
      clientResponse,
    });
    expect(res.status).toBe(401);
  });

  it('session cookie sets HttpOnly and SameSite=Lax', async () => {
    const challengeRes = await request(app).post('/api/auth/challenge').send({ email });
    const { challenge } = challengeRes.body.data;
    const clientResponse = crypto
      .createHmac('sha256', authProofHash)
      .update(challenge)
      .digest('hex');

    const loginRes = await request(app).post('/api/auth/login').send({
      email,
      challenge,
      clientResponse,
    });

    const setCookieHeader = (loginRes.headers['set-cookie'] as string[] | undefined)?.[0] ?? '';
    expect(setCookieHeader).toContain('HttpOnly');
    expect(setCookieHeader.toLowerCase()).toContain('samesite=lax');
  });
});

describe('SEC-04: Cross-user access control & unauthenticated blocking', () => {
  let cookieA: string;
  let cookieB: string;
  let sessionIdA: string;

  beforeAll(async () => {
    const a = await registerAndLogin({ name: 'CrossUserA', email: `cross-a-${Date.now()}@test.local` });
    const b = await registerAndLogin({ name: 'CrossUserB', email: `cross-b-${Date.now()}@test.local` });
    cookieA = a.cookie;
    cookieB = b.cookie;

    await request(app)
      .put('/api/vault')
      .set('Cookie', cookieA)
      .send({
        expectedVersion: 1,
        encryptedPayload: {
          version: 1,
          encryption: {
            algorithm: 'AES-256-GCM',
            iv: crypto.randomBytes(12).toString('base64'),
            ciphertext: Buffer.from('user-a-unique-ciphertext-marker').toString('base64'),
            tag: crypto.randomBytes(16).toString('base64'),
          },
        },
      });

    const sessRes = await request(app).get('/api/security/sessions').set('Cookie', cookieA);
    sessionIdA = sessRes.body.data[0].id;
  });

  it('User B vault GET never returns User A ciphertext', async () => {
    const res = await request(app).get('/api/vault').set('Cookie', cookieB);
    expect(res.status).toBe(200);
    const marker = Buffer.from('user-a-unique-ciphertext-marker').toString('base64');
    expect(JSON.stringify(res.body)).not.toContain(marker);
  });

  it('User B cannot revoke User A session (403 Forbidden)', async () => {
    const res = await request(app)
      .delete(`/api/security/sessions/${sessionIdA}`)
      .set('Cookie', cookieB);
    expect(res.status).toBe(403);
  });

  it('invalid UUID on DELETE /api/security/sessions/:id returns 400 instead of 500', async () => {
    const res = await request(app)
      .delete('/api/security/sessions/not-a-valid-uuid')
      .set('Cookie', cookieA);
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('VALIDATION_ERROR');
  });

  it('unauthenticated requests to protected endpoints return 401', async () => {
    const endpoints = [
      request(app).get('/api/vault'),
      request(app).get('/api/security/sessions'),
      request(app).get('/api/security/events'),
      request(app).get('/api/user/profile'),
      request(app).get('/api/auth/me'),
    ];
    const results = await Promise.all(endpoints);
    for (const r of results) {
      expect(r.status).toBe(401);
    }
  });
});

describe('SEC-05: Vault CRUD, OCC & Profile Validation', () => {
  let cookie: string;

  beforeAll(async () => {
    const r = await registerAndLogin({ name: 'VaultUser', email: `vault-test-${Date.now()}@test.local` });
    cookie = r.cookie;
  });

  const validPayload = {
    expectedVersion: 1,
    encryptedPayload: {
      version: 1,
      encryption: {
        algorithm: 'AES-256-GCM',
        iv: crypto.randomBytes(12).toString('base64'),
        ciphertext: crypto.randomBytes(64).toString('base64'),
        tag: crypto.randomBytes(16).toString('base64'),
      },
    },
  };

  it('PUT /api/vault succeeds & increments version', async () => {
    const res = await request(app).put('/api/vault').set('Cookie', cookie).send(validPayload);
    expect(res.status).toBe(200);
    expect(res.body.data?.version).toBe(2);
  });

  it('PUT /api/vault with stale version returns 409 Conflict', async () => {
    const res = await request(app)
      .put('/api/vault')
      .set('Cookie', cookie)
      .send({ ...validPayload, expectedVersion: 1 });
    expect(res.status).toBe(409);
  });

  it('PUT /api/vault rejects non-AES-256-GCM algorithm', async () => {
    const res = await request(app)
      .put('/api/vault')
      .set('Cookie', cookie)
      .send({
        expectedVersion: 2,
        encryptedPayload: {
          version: 1,
          encryption: {
            algorithm: 'PLAINTEXT',
            iv: 'aabbcc',
            ciphertext: 'secret',
          },
        },
      });
    expect(res.status).toBe(400);
  });

  it('PUT /api/user/profile rejects > 100 character name with 400 (not 500)', async () => {
    const res = await request(app)
      .put('/api/user/profile')
      .set('Cookie', cookie)
      .send({ name: 'A'.repeat(150) });
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('VALIDATION_ERROR');
  });
});

describe('SEC-06: 2FA isolation, overwrite guard & atomic recovery codes', () => {
  let cookie: string;
  let userId: string;
  let authProofHash: string;
  const email = `totp-sec-${Date.now()}@test.local`;
  let secret = '';
  let recoveryCodes: string[] = [];

  beforeAll(async () => {
    const r = await registerAndLogin({ name: 'TotpUser', email });
    cookie = r.cookie;
    userId = r.userId;
    authProofHash = r.authProofHash;
  });

  it('POST /api/2fa/setup stores encrypted TOTP secret and hashed recovery codes', async () => {
    const res = await request(app).post('/api/2fa/setup').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('otpAuthUrl');
    expect(res.body.data).toHaveProperty('qrCodeDataUrl');
    secret = res.body.data.secret;
    recoveryCodes = res.body.data.recoveryCodes;

    const dbUser = await prisma.user.findUnique({ where: { id: userId } });
    expect(dbUser?.encryptedTotpSecret).toBeTruthy();
    expect(dbUser?.encryptedTotpSecret).not.toBe(secret);
    expect(dbUser?.encryptedTotpSecret?.split(':')).toHaveLength(3);

    const dbCodes = await prisma.recoveryCode.findMany({ where: { userId } });
    expect(dbCodes).toHaveLength(10);
    for (const rc of dbCodes) {
      expect(recoveryCodes).not.toContain(rc.codeHash);
    }
  });

  it('2FA-pending login returns twoFactorToken that CANNOT access /api/vault', async () => {
    // Enable 2FA first
    const step = Math.floor(Date.now() / 1000 / 30);
    const validOtp = TotpService.computeCode(secret, step);
    const enableRes = await request(app)
      .post('/api/2fa/verify')
      .set('Cookie', cookie)
      .send({ code: validOtp });
    expect(enableRes.status).toBe(200);

    // Attempt login without TOTP code
    const chalRes = await request(app).post('/api/auth/challenge').send({ email });
    const challenge = chalRes.body.data.challenge;
    const clientResponse = crypto.createHmac('sha256', authProofHash).update(challenge).digest('hex');

    const loginRes = await request(app).post('/api/auth/login').send({
      email,
      challenge,
      clientResponse,
    });
    expect(loginRes.status).toBe(401);
    const twoFactorToken = loginRes.body.error?.details?.twoFactorToken;
    expect(twoFactorToken).toBeDefined();

    // Verify twoFactorToken cannot access protected vault or profile
    const vaultTry = await request(app)
      .get('/api/vault')
      .set('Authorization', `Bearer ${twoFactorToken}`);
    expect(vaultTry.status).toBe(401);
  });

  it('POST /api/2fa/setup is BLOCKED once 2FA is already enabled (prevents overwrite attack)', async () => {
    const res = await request(app).post('/api/2fa/setup').set('Cookie', cookie);
    expect(res.status).toBe(400);
  });

  it('concurrent use of the same recovery code only allows ONE verification', async () => {
    const code = recoveryCodes[3];
    const [r1, r2] = await Promise.all([
      request(app).post('/api/2fa/recovery/verify').set('Cookie', cookie).send({ recoveryCode: code }),
      request(app).post('/api/2fa/recovery/verify').set('Cookie', cookie).send({ recoveryCode: code }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 401]);
  });
});

describe('SEC-07: HTTP Security Headers & Session Rotation', () => {
  it('responses include strict security headers', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['strict-transport-security']).toContain('max-age');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  });

  it('POST /api/auth/refresh rotates session token and invalidates previous cookie', async () => {
    const { cookie: oldCookie } = await registerAndLogin({
      name: 'RotateUser',
      email: `rotate-${Date.now()}@test.local`,
    });

    const refreshRes = await request(app).post('/api/auth/refresh').set('Cookie', oldCookie);
    expect(refreshRes.status).toBe(200);
    const newCookie = refreshRes.headers['set-cookie']?.[0];
    expect(newCookie).toBeDefined();
    expect(newCookie).not.toBe(oldCookie);

    // Old cookie must now be invalid!
    const oldTry = await request(app).get('/api/auth/me').set('Cookie', oldCookie);
    expect(oldTry.status).toBe(401);

    // New cookie must succeed
    const newTry = await request(app).get('/api/auth/me').set('Cookie', newCookie!);
    expect(newTry.status).toBe(200);
  });
});
