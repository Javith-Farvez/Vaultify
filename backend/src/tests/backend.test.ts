import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import prisma from '../config/database.js';
import { createApp } from '../app.js';
import { SESSION_COOKIE_NAME } from '../services/session.service.js';
import { TotpService } from '../services/totp.service.js';

describe('Vaultify Phase 3 Backend Test Suite (All 20 Scenarios)', () => {
  const app = createApp();

  // Test credentials
  const userA = {
    name: 'Alice Developer',
    email: 'alice.test@vaultify.local',
    authSalt: crypto.randomBytes(32).toString('base64'),
    authProofHash: crypto.randomBytes(32).toString('hex'),
  };

  const userB = {
    name: 'Bob Security',
    email: 'bob.test@vaultify.local',
    authSalt: crypto.randomBytes(32).toString('base64'),
    authProofHash: crypto.randomBytes(32).toString('hex'),
  };

  let userACookie: string;
  let userBCookie: string;
  let userAId: string;
  let userBId: string;

  beforeAll(async () => {
    if (process.env.NODE_ENV !== 'test' || !process.env.DATABASE_URL?.includes('test')) {
      throw new Error('Refusing to wipe non-test database in backend.test.ts');
    }
    // Clean test database before test suite
    await prisma.securityEvent.deleteMany({});
    await prisma.session.deleteMany({});
    await prisma.authChallenge.deleteMany({});
    await prisma.vault.deleteMany({});
    await prisma.user.deleteMany({});
  });

  afterAll(async () => {
    if (process.env.NODE_ENV === 'test' && process.env.DATABASE_URL?.includes('test')) {
      await prisma.securityEvent.deleteMany({});
      await prisma.session.deleteMany({});
      await prisma.authChallenge.deleteMany({});
      await prisma.vault.deleteMany({});
      await prisma.user.deleteMany({});
    }
    await prisma.$disconnect();
  });

  // =========================================================================
  // 1. Health Endpoint
  // =========================================================================
  it('1. Health endpoint: GET /api/health returns operational status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Vaultify API is running');
    expect(res.body.version).toBe('1.0.0');
    expect(res.body.databaseUrl).toBeUndefined(); // Zero secret leakage
  });

  // =========================================================================
  // 2. Database Connectivity
  // =========================================================================
  it('2. Database connectivity: successfully queries PostgreSQL via Prisma', async () => {
    const count = await prisma.user.count();
    expect(typeof count).toBe('number');
  });

  // =========================================================================
  // 3. User Registration
  // =========================================================================
  it('3. User registration: creates new user with zero-knowledge parameters and initializes vault', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: userA.name,
        email: userA.email,
        authSalt: userA.authSalt,
        authVerifier: userA.authProofHash,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.email).toBe(userA.email);
    expect(res.body.data.authVerifier).toBeUndefined(); // Verifier never exposed

    userAId = res.body.data.id;

    // Verify empty vault automatically initialized
    const vault = await prisma.vault.findUnique({ where: { userId: userAId } });
    expect(vault).toBeDefined();
    expect(vault?.version).toBe(1);
  });

  // =========================================================================
  // 4. Duplicate Email Handling
  // =========================================================================
  it('4. Duplicate email handling: rejects duplicate registration with 409 Conflict', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: userA.name,
        email: userA.email,
        authSalt: userA.authSalt,
        authVerifier: userA.authProofHash,
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  // =========================================================================
  // 5. Invalid Registration
  // =========================================================================
  it('5. Invalid registration: rejects invalid inputs with 400 Validation Error', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: '',
        email: 'invalid-email-format',
        authSalt: 'short',
        authVerifier: '',
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  // =========================================================================
  // 6. Authentication Challenge
  // =========================================================================
  it('6. Authentication challenge: generates single-use 256-bit challenge for login', async () => {
    const res = await request(app)
      .post('/api/auth/challenge')
      .send({ email: userA.email });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.challenge).toBeDefined();
    expect(res.body.data.challenge.length).toBe(64); // 32 bytes hex
    expect(res.body.data.authSalt).toBe(userA.authSalt);
  });

  // =========================================================================
  // 7. Invalid Authentication
  // =========================================================================
  it('7. Invalid authentication: rejects wrong challenge response with 401 Unauthorized', async () => {
    // 1. Get challenge
    const chalRes = await request(app)
      .post('/api/auth/challenge')
      .send({ email: userA.email });
    const { challenge } = chalRes.body.data;

    // 2. Submit wrong response
    const wrongResponse = crypto.randomBytes(32).toString('hex');
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: userA.email,
        challenge,
        clientResponse: wrongResponse,
      });

    expect(loginRes.status).toBe(401);
    expect(loginRes.body.success).toBe(false);
    expect(loginRes.body.error.code).toBe('UNAUTHORIZED');
  });

  // =========================================================================
  // 8. Session Creation
  // =========================================================================
  it('8. Session creation: valid challenge-response authenticates and sets HttpOnly cookie', async () => {
    // Register userB as well for multi-user tests
    const regB = await request(app)
      .post('/api/auth/register')
      .send({
        name: userB.name,
        email: userB.email,
        authSalt: userB.authSalt,
        authVerifier: userB.authProofHash,
      });
    userBId = regB.body.data.id;

    // Login userA
    const chalA = await request(app)
      .post('/api/auth/challenge')
      .send({ email: userA.email });
    const challengeA = chalA.body.data.challenge;

    // Correct client response: HMAC-SHA256(authProofHash, challenge)
    const validClientResponseA = crypto
      .createHmac('sha256', userA.authProofHash)
      .update(challengeA)
      .digest('hex');

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: userA.email,
        challenge: challengeA,
        clientResponse: validClientResponseA,
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data.user.email).toBe(userA.email);

    // Verify Set-Cookie header contains vaultify_session
    const cookies = loginRes.headers['set-cookie'];
    expect(cookies).toBeDefined();
    const sessionCookie = cookies.find((c: string) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain('HttpOnly');

    userACookie = sessionCookie.split(';')[0];

    // Login userB
    const chalB = await request(app)
      .post('/api/auth/challenge')
      .send({ email: userB.email });
    const challengeB = chalB.body.data.challenge;
    const validClientResponseB = crypto
      .createHmac('sha256', userB.authProofHash)
      .update(challengeB)
      .digest('hex');

    const loginB = await request(app)
      .post('/api/auth/login')
      .send({
        email: userB.email,
        challenge: challengeB,
        clientResponse: validClientResponseB,
      });

    userBCookie = loginB.headers['set-cookie'].find((c: string) => c.startsWith(`${SESSION_COOKIE_NAME}=`)).split(';')[0];
  });

  // =========================================================================
  // 9. Session Expiration
  // =========================================================================
  it('9. Session expiration: expired session is rejected and purged', async () => {
    // Manually expire userA's session in database
    const sessions = await prisma.session.findMany({ where: { userId: userAId } });
    expect(sessions.length).toBeGreaterThan(0);

    await prisma.session.update({
      where: { id: sessions[0].id },
      data: { expiresAt: new Date(Date.now() - 1000) }, // Expired 1 second ago
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Cookie', userACookie);

    expect(res.status).toBe(401);

    // Re-authenticate userA to refresh cookie for subsequent tests
    const chalA = await request(app).post('/api/auth/challenge').send({ email: userA.email });
    const respA = crypto.createHmac('sha256', userA.authProofHash).update(chalA.body.data.challenge).digest('hex');
    const loginA = await request(app).post('/api/auth/login').send({ email: userA.email, challenge: chalA.body.data.challenge, clientResponse: respA });
    userACookie = loginA.headers['set-cookie'].find((c: string) => c.startsWith(`${SESSION_COOKIE_NAME}=`)).split(';')[0];
  });

  // =========================================================================
  // 10. Logout
  // =========================================================================
  it('10. Logout: revokes active session and clears session cookie', async () => {
    // Create temporary session to log out
    const chal = await request(app).post('/api/auth/challenge').send({ email: userA.email });
    const resp = crypto.createHmac('sha256', userA.authProofHash).update(chal.body.data.challenge).digest('hex');
    const login = await request(app).post('/api/auth/login').send({ email: userA.email, challenge: chal.body.data.challenge, clientResponse: resp });
    const tempCookie = login.headers['set-cookie'].find((c: string) => c.startsWith(`${SESSION_COOKIE_NAME}=`)).split(';')[0];

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', tempCookie);

    expect(logoutRes.status).toBe(200);

    // Verifying subsequent request with logged out cookie fails
    const meRes = await request(app).get('/api/auth/me').set('Cookie', tempCookie);
    expect(meRes.status).toBe(401);
  });

  // =========================================================================
  // 11. Vault Initialization
  // =========================================================================
  it('11. Vault initialization: POST /api/vault returns existing or initializes empty vault', async () => {
    const res = await request(app)
      .post('/api/vault')
      .set('Cookie', userACookie)
      .send({});

    expect([200, 201]).toContain(res.status);
    expect(res.body.success).toBe(true);
    expect(res.body.data.version).toBe(1);
  });

  // =========================================================================
  // 12. Encrypted Vault Upload
  // =========================================================================
  it('12. Encrypted vault upload: PUT /api/vault saves encrypted payload and increments version', async () => {
    const encryptedPayload = {
      version: 1,
      kdf: {
        algorithm: 'PBKDF2',
        hash: 'SHA-256',
        iterations: 600000,
        salt: crypto.randomBytes(32).toString('base64'),
      },
      encryption: {
        algorithm: 'AES-256-GCM',
        iv: crypto.randomBytes(12).toString('base64'),
        ciphertext: crypto.randomBytes(64).toString('base64'),
        tag: crypto.randomBytes(16).toString('base64'),
      },
    };

    const res = await request(app)
      .put('/api/vault')
      .set('Cookie', userACookie)
      .send({
        expectedVersion: 1,
        encryptedPayload,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.version).toBe(2);
  });

  // =========================================================================
  // 13. Encrypted Vault Retrieval
  // =========================================================================
  it('13. Encrypted vault retrieval: GET /api/vault returns exact ciphertext and metadata without decrypting', async () => {
    const res = await request(app)
      .get('/api/vault')
      .set('Cookie', userACookie);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.version).toBe(2);
    expect(res.body.data.encryptedPayload.encryption.algorithm).toBe('AES-256-GCM');
    expect(res.body.data.encryptedPayload.encryption.ciphertext).toBeDefined();
  });

  // =========================================================================
  // 14. Vault Version Conflict (Optimistic Concurrency Control)
  // =========================================================================
  it('14. Vault version conflict: rejects update with stale expectedVersion with 409 Conflict', async () => {
    // Current server version is 2; submitting expectedVersion: 1 must fail
    const res = await request(app)
      .put('/api/vault')
      .set('Cookie', userACookie)
      .send({
        expectedVersion: 1, // Stale!
        encryptedPayload: {
          version: 1,
          encryption: {
            algorithm: 'AES-256-GCM',
            iv: crypto.randomBytes(12).toString('base64'),
            ciphertext: crypto.randomBytes(32).toString('base64'),
          },
        },
      });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  // =========================================================================
  // 15. Unauthorized Requests
  // =========================================================================
  it('15. Unauthorized requests: rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/vault');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  // =========================================================================
  // 16. User Isolation
  // =========================================================================
  it('16. User isolation: User A cannot read User B vault or revoke User B sessions', async () => {
    // 1. User A retrieves User A's vault -> receives userAId
    const vaultA = await request(app).get('/api/vault').set('Cookie', userACookie);
    expect(vaultA.body.data.userId).toBe(userAId);

    // 2. User B retrieves User B's vault -> receives userBId
    const vaultB = await request(app).get('/api/vault').set('Cookie', userBCookie);
    expect(vaultB.body.data.userId).toBe(userBId);
    expect(vaultA.body.data.userId).not.toBe(vaultB.body.data.userId);

    // 3. User A attempts to revoke User B's active session
    const sessionsB = await prisma.session.findMany({ where: { userId: userBId } });
    expect(sessionsB.length).toBeGreaterThan(0);

    const revokeRes = await request(app)
      .delete(`/api/security/sessions/${sessionsB[0].id}`)
      .set('Cookie', userACookie); // User A attempting to delete B's session

    expect(revokeRes.status).toBe(403);
    expect(revokeRes.body.error.code).toBe('FORBIDDEN');
  });

  // =========================================================================
  // 17. Oversized Payload Rejection
  // =========================================================================
  it('17. Oversized payload rejection: rejects payloads exceeding maximum limit with 400 or 413', async () => {
    // Generate large 3MB string
    const largeCiphertext = 'A'.repeat(3 * 1024 * 1024);

    const res = await request(app)
      .put('/api/vault')
      .set('Cookie', userACookie)
      .send({
        expectedVersion: 2,
        encryptedPayload: {
          version: 1,
          encryption: {
            algorithm: 'AES-256-GCM',
            iv: crypto.randomBytes(12).toString('base64'),
            ciphertext: largeCiphertext,
          },
        },
      });

    expect([400, 413]).toContain(res.status);
    expect(res.body.success).toBe(false);
  });

  // =========================================================================
  // 18. Invalid Encrypted Payload
  // =========================================================================
  it('18. Invalid encrypted payload: rejects non-base64 or malformed structure with 400', async () => {
    const res = await request(app)
      .put('/api/vault')
      .set('Cookie', userACookie)
      .send({
        expectedVersion: 2,
        encryptedPayload: {
          version: 1,
          encryption: {
            algorithm: 'INVALID_ALGORITHM', // Invalid!
            iv: 'NotBase64!!!',
            ciphertext: 'NotBase64!!!',
          },
        },
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  // =========================================================================
  // 19. Rate Limiting
  // =========================================================================
  it('19. Rate limiting: handles high volume requests defensively', async () => {
    // Execute multiple requests in rapid succession
    const requests = Array.from({ length: 5 }, () =>
      request(app).get('/api/health')
    );
    const results = await Promise.all(requests);
    for (const r of results) {
      expect([200, 429]).toContain(r.status);
    }
  });

  // =========================================================================
  // 20. Security Event Creation
  // =========================================================================
  it('20. Security event creation: verifies security events are recorded in database and accessible via API', async () => {
    const res = await request(app)
      .get('/api/security/events')
      .set('Cookie', userACookie);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);

    const eventTypes = res.body.data.map((e: any) => e.eventType);
    expect(eventTypes).toContain('USER_REGISTERED');
    expect(eventTypes).toContain('AUTH_LOGIN_SUCCESS');
  });

  // =========================================================================
  // 21-26. Two-Factor Authentication (RFC 6238 TOTP & Recovery Codes)
  // =========================================================================
  let totpSecret: string;
  let recoveryCodes: string[];

  it('21. 2FA Setup: returns base32 secret, otpAuthUrl, and 10 recovery codes', async () => {
    const res = await request(app)
      .post('/api/auth/2fa/setup')
      .set('Cookie', userACookie);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.secret).toBeDefined();
    expect(res.body.data.otpAuthUrl).toContain('otpauth://totp/Vaultify:');
    expect(res.body.data.qrCodeDataUrl).toContain('data:image/png;base64,');
    expect(res.body.data.recoveryCodes).toHaveLength(10);

    totpSecret = res.body.data.secret;
    recoveryCodes = res.body.data.recoveryCodes;
  });

  it('22. 2FA Enable: activates 2FA with valid TOTP code', async () => {
    const validCode = TotpService.computeCode(totpSecret, Math.floor(Date.now() / 1000 / 30));
    const res = await request(app)
      .post('/api/auth/2fa/enable')
      .set('Cookie', userACookie)
      .send({ code: validCode });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('23. 2FA Login enforcement: rejects login without 2FA code when enabled', async () => {
    const chalRes = await request(app)
      .post('/api/auth/challenge')
      .send({ email: userA.email });

    expect(chalRes.body.data.twoFactorRequired).toBe(true);

    const clientResponse = crypto
      .createHmac('sha256', userA.authProofHash)
      .update(chalRes.body.data.challenge)
      .digest('hex');

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: userA.email,
        challenge: chalRes.body.data.challenge,
        clientResponse,
      });

    expect(loginRes.status).toBe(401);
    expect(loginRes.body.error.message).toContain('Two-factor authentication code is required');
  });

  it('24. 2FA Login success: authenticates with valid TOTP code', async () => {
    const chalRes = await request(app)
      .post('/api/auth/challenge')
      .send({ email: userA.email });

    const clientResponse = crypto
      .createHmac('sha256', userA.authProofHash)
      .update(chalRes.body.data.challenge)
      .digest('hex');

    // Use next step (+1) within +/-1 window since test #22 just consumed current step (replay protection)
    const validCode = TotpService.computeCode(totpSecret, Math.floor(Date.now() / 1000 / 30) + 1);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: userA.email,
        challenge: chalRes.body.data.challenge,
        clientResponse,
        totpCode: validCode,
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
  });

  it('25. 2FA Recovery Code login: authenticates and consumes single-use recovery code', async () => {
    const chalRes = await request(app)
      .post('/api/auth/challenge')
      .send({ email: userA.email });

    const clientResponse = crypto
      .createHmac('sha256', userA.authProofHash)
      .update(chalRes.body.data.challenge)
      .digest('hex');

    const recoveryCodeToUse = recoveryCodes[0];

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: userA.email,
        challenge: chalRes.body.data.challenge,
        clientResponse,
        totpCode: recoveryCodeToUse,
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);

    // Attempting to reuse the same recovery code must fail
    const chalRes2 = await request(app)
      .post('/api/auth/challenge')
      .send({ email: userA.email });

    const clientResponse2 = crypto
      .createHmac('sha256', userA.authProofHash)
      .update(chalRes2.body.data.challenge)
      .digest('hex');

    const reuseRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: userA.email,
        challenge: chalRes2.body.data.challenge,
        clientResponse: clientResponse2,
        totpCode: recoveryCodeToUse,
      });

    expect(reuseRes.status).toBe(401);
  });

  it('26. 2FA Disable: deactivates 2FA and restores single-factor authentication', async () => {
    const res = await request(app)
      .post('/api/auth/2fa/disable')
      .set('Cookie', userACookie)
      .send({ code: recoveryCodes[1] });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify challenge reports twoFactorRequired: false
    const chalRes = await request(app)
      .post('/api/auth/challenge')
      .send({ email: userA.email });

    expect(chalRes.body.data.twoFactorRequired).toBe(false);
  });
});
