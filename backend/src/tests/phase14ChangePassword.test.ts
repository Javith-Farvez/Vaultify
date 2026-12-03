import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../app.js';
import prisma from '../config/database.js';

const app = createApp();

describe('Phase 14 – Zero-Knowledge Master Password Rotation API', () => {
  const email = `p14_chgpwd_${Date.now()}@vaultify.test`;
  const oldSalt = crypto.randomBytes(32).toString('base64');
  const oldVerifier = crypto.randomBytes(32).toString('hex');
  const newSalt = crypto.randomBytes(32).toString('base64');
  const newVerifier = crypto.randomBytes(32).toString('hex');
  let userId = '';
  let cookiePrimary = '';
  let cookieOther = '';

  beforeAll(async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Rotate Tester',
      email,
      authSalt: oldSalt,
      authVerifier: oldVerifier,
    });
    userId = reg.body.data.id;

    // Session 1
    const c1 = await request(app).post('/api/auth/challenge').send({ email });
    const l1 = await request(app).post('/api/auth/login').send({
      email,
      challenge: c1.body.data.challenge,
      clientResponse: crypto.createHmac('sha256', oldVerifier).update(c1.body.data.challenge).digest('hex'),
    });
    cookiePrimary = l1.headers['set-cookie'][0];

    // Session 2
    const c2 = await request(app).post('/api/auth/challenge').send({ email });
    const l2 = await request(app).post('/api/auth/login').send({
      email,
      challenge: c2.body.data.challenge,
      clientResponse: crypto.createHmac('sha256', oldVerifier).update(c2.body.data.challenge).digest('hex'),
    });
    cookieOther = l2.headers['set-cookie'][0];
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it('rejects wrong current proof, enforces vault OCC, rotates credentials atomically, and revokes other sessions', async () => {
    const newEncryptedVault = {
      version: 1,
      encryption: {
        algorithm: 'AES-256-GCM',
        iv: crypto.randomBytes(12).toString('base64'),
        ciphertext: crypto.randomBytes(48).toString('base64'),
        tag: crypto.randomBytes(16).toString('base64'),
      },
    };

    // Wrong current proof rejected with 401
    const cBad = await request(app).post('/api/auth/challenge').send({ email });
    const badRes = await request(app)
      .post('/api/auth/change-password')
      .set('Cookie', cookiePrimary)
      .send({
        challenge: cBad.body.data.challenge,
        currentClientResponse: crypto.randomBytes(32).toString('hex'),
        newAuthSalt: newSalt,
        newAuthVerifier: newVerifier,
        expectedVaultVersion: 1,
        newEncryptedVault,
      });
    expect(badRes.status).toBe(401);

    // Wrong vault version rejected with 409
    const cOcc = await request(app).post('/api/auth/challenge').send({ email });
    const occRes = await request(app)
      .post('/api/auth/change-password')
      .set('Cookie', cookiePrimary)
      .send({
        challenge: cOcc.body.data.challenge,
        currentClientResponse: crypto
          .createHmac('sha256', oldVerifier)
          .update(cOcc.body.data.challenge)
          .digest('hex'),
        newAuthSalt: newSalt,
        newAuthVerifier: newVerifier,
        expectedVaultVersion: 99,
        newEncryptedVault,
      });
    expect(occRes.status).toBe(409);

    // Valid rotation succeeds
    const cGood = await request(app).post('/api/auth/challenge').send({ email });
    const goodRes = await request(app)
      .post('/api/auth/change-password')
      .set('Cookie', cookiePrimary)
      .send({
        challenge: cGood.body.data.challenge,
        currentClientResponse: crypto
          .createHmac('sha256', oldVerifier)
          .update(cGood.body.data.challenge)
          .digest('hex'),
        newAuthSalt: newSalt,
        newAuthVerifier: newVerifier,
        expectedVaultVersion: 1,
        newEncryptedVault,
      });
    expect(goodRes.status).toBe(200);
    expect(goodRes.body.data.vaultVersion).toBe(2);
    expect(goodRes.body.data.revokedOtherSessions).toBe(1);

    // Other session is revoked immediately
    const otherCheck = await request(app).get('/api/vault').set('Cookie', cookieOther);
    expect(otherCheck.status).toBe(401);

    // Old verifier can no longer log in; new verifier logs in cleanly
    const cLoginOld = await request(app).post('/api/auth/challenge').send({ email });
    expect(cLoginOld.body.data.authSalt).toBe(newSalt);
    const oldTry = await request(app).post('/api/auth/login').send({
      email,
      challenge: cLoginOld.body.data.challenge,
      clientResponse: crypto
        .createHmac('sha256', oldVerifier)
        .update(cLoginOld.body.data.challenge)
        .digest('hex'),
    });
    expect(oldTry.status).toBe(401);

    const cLoginNew = await request(app).post('/api/auth/challenge').send({ email });
    const newTry = await request(app).post('/api/auth/login').send({
      email,
      challenge: cLoginNew.body.data.challenge,
      clientResponse: crypto
        .createHmac('sha256', newVerifier)
        .update(cLoginNew.body.data.challenge)
        .digest('hex'),
    });
    expect(newTry.status).toBe(200);
  });
});

