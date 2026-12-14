import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../app.js';
import prisma from '../config/database.js';
import { env } from '../config/environment.js';

const app = createApp();

describe('Authentication Test Isolation & Challenge-Response Parity', () => {
  const createdEmails: string[] = [];

  afterAll(async () => {
    if (createdEmails.length > 0) {
      await prisma.user.deleteMany({
        where: { email: { in: createdEmails } },
      });
    }
    await prisma.$disconnect();
  });

  it('always binds Vitest runs to vaultify_test_db rather than production/development vaultify_db', () => {
    expect(process.env.NODE_ENV).toBe('test');
    expect(env.NODE_ENV).toBe('test');
    expect(env.DATABASE_URL).toContain('vaultify_test_db');
  });

  it('authenticates valid challenge-response credentials and rejects missing users cleanly', async () => {
    const email = `auth_guard_${Date.now()}@vaultify.test`;
    createdEmails.push(email);

    const password = 'Mobile-Guard-Password-2026!';
    const rawSalt = crypto.randomBytes(32);
    const authSaltB64 = rawSalt.toString('base64');

    // Mirror exact mobile/web/Kotlin domain separation: SHA256(salt || domain) -> PBKDF2 -> SHA256(prefix || authKey)
    const domainSalt = crypto
      .createHash('sha256')
      .update(Buffer.concat([rawSalt, Buffer.from('vaultify-v1:client-authentication-domain', 'utf8')]))
      .digest();
    const authKey = crypto.pbkdf2Sync(Buffer.from(password, 'utf8'), domainSalt, 10000, 32, 'sha256');
    const authProofHashHex = crypto
      .createHash('sha256')
      .update(Buffer.concat([Buffer.from('vaultify-auth-proof-v1:', 'utf8'), authKey]))
      .digest('hex');

    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Auth Guard User',
      email,
      authSalt: authSaltB64,
      authVerifier: authProofHashHex,
    });
    expect(regRes.status).toBe(201);

    // Registered user receives real salt, re-derives using same password + ch.authSalt, and logs in
    const chRes = await request(app).post('/api/auth/challenge').send({ email });
    expect(chRes.status).toBe(200);
    expect(chRes.body.data.authSalt).toBe(authSaltB64);

    const returnedSalt = Buffer.from(chRes.body.data.authSalt, 'base64');
    const loginDomainSalt = crypto
      .createHash('sha256')
      .update(Buffer.concat([returnedSalt, Buffer.from('vaultify-v1:client-authentication-domain', 'utf8')]))
      .digest();
    const loginAuthKey = crypto.pbkdf2Sync(
      Buffer.from(password, 'utf8'),
      loginDomainSalt,
      10000,
      32,
      'sha256'
    );
    const loginProofHex = crypto
      .createHash('sha256')
      .update(Buffer.concat([Buffer.from('vaultify-auth-proof-v1:', 'utf8'), loginAuthKey]))
      .digest('hex');
    const clientResponse = crypto
      .createHmac('sha256', loginProofHex)
      .update(chRes.body.data.challenge)
      .digest('hex');

    const loginRes = await request(app)
      .post('/api/auth/login')
      .set('X-Vaultify-Client', 'mobile-app')
      .send({
        email,
        challenge: chRes.body.data.challenge,
        clientResponse,
      });

    expect(loginRes.status).toBe(200);
    expect(typeof loginRes.body.data.token).toBe('string');

    // Missing user triggers anti-enumeration synthetic challenge and 401 Invalid authentication credentials
    const missingCh = await request(app)
      .post('/api/auth/challenge')
      .send({ email: 'does.not.exist@vaultify.test' });
    expect(missingCh.status).toBe(200);
    expect(missingCh.body.data.authSalt).toBeTruthy();

    const missingLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Vaultify-Client', 'mobile-app')
      .send({
        email: 'does.not.exist@vaultify.test',
        challenge: missingCh.body.data.challenge,
        clientResponse: 'a'.repeat(64),
      });
    expect(missingLogin.status).toBe(401);
    expect(missingLogin.body.error.message).toBe('Invalid authentication credentials');
  });
});

