import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../app.js';
import prisma from '../config/database.js';

const app = createApp();

describe('Mobile Registration Backend Integration & Transaction Atomicity', () => {
  const createdEmails: string[] = [];

  afterAll(async () => {
    if (createdEmails.length > 0) {
      await prisma.user.deleteMany({
        where: { email: { in: createdEmails } },
      });
    }
  });

  it('registers mobile user atomically with vault, rejects duplicates cleanly, and issues mobile Bearer token', async () => {
    const email = `mobile_reg_${Date.now()}@vaultify.test`;
    createdEmails.push(email);
    const authSalt = crypto.randomBytes(32).toString('base64');
    const authVerifier = crypto.randomBytes(32).toString('hex');

    // Validation failure returns 400 with field details
    const badRes = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-email',
      authSalt: 'short',
      authVerifier: 'short',
    });
    expect(badRes.status).toBe(400);
    expect(badRes.body.success).toBe(false);
    expect(Array.isArray(badRes.body.error.details)).toBe(true);

    // Concurrent duplicate registration only creates ONE user and returns 409 for the loser
    const [r1, r2] = await Promise.all([
      request(app).post('/api/auth/register').send({
        name: 'Mobile QA User',
        email,
        authSalt,
        authVerifier,
      }),
      request(app).post('/api/auth/register').send({
        name: 'Mobile QA User',
        email,
        authSalt,
        authVerifier,
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const dbUser = await prisma.user.findUnique({
      where: { email },
      include: { vaults: true },
    });
    expect(dbUser).not.toBeNull();
    expect(dbUser?.vaults).toHaveLength(1);

    // Challenge -> Mobile login issues Bearer token
    const chRes = await request(app).post('/api/auth/challenge').send({ email });
    expect(chRes.status).toBe(200);
    const clientResponse = crypto
      .createHmac('sha256', authVerifier)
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
    expect(loginRes.body.data.user.email).toBe(email);
  });
});

