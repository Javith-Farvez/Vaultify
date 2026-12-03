import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../app.js';
import prisma from '../config/database.js';

const app = createApp();

async function registerAndLoginWithKey(prefix: string) {
  const email = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@vaultify.test`;
  const authSalt = crypto.randomBytes(32).toString('base64');
  const authVerifier = crypto.randomBytes(32).toString('hex');

  const reg = await request(app).post('/api/auth/register').send({
    name: `Emergency ${prefix}`,
    email,
    authSalt,
    authVerifier,
  });
  const userId = reg.body.data.id as string;

  const chal = await request(app).post('/api/auth/challenge').send({ email });
  const clientResponse = crypto
    .createHmac('sha256', authVerifier)
    .update(chal.body.data.challenge)
    .digest('hex');

  const login = await request(app).post('/api/auth/login').send({
    email,
    challenge: chal.body.data.challenge,
    clientResponse,
  });
  const cookie = login.headers['set-cookie'][0];

  const pub = crypto.randomBytes(65).toString('base64');
  const fp = crypto.createHash('sha256').update(Buffer.from(pub, 'base64')).digest('hex');
  await request(app)
    .put('/api/shares/keys/me')
    .set('Cookie', cookie)
    .send({
      ecdhPublicKey: pub,
      encryptedEcdhPrivateKey: JSON.stringify({
        version: 1,
        iv: crypto.randomBytes(12).toString('base64'),
        ciphertext: crypto.randomBytes(64).toString('base64'),
      }),
      keyFingerprint: fp,
    });

  return { userId, email, cookie };
}

describe('Phase 12 – Backend Emergency Access Workflow API', () => {
  let owner: Awaited<ReturnType<typeof registerAndLoginWithKey>>;
  let contact: Awaited<ReturnType<typeof registerAndLoginWithKey>>;
  let outsider: Awaited<ReturnType<typeof registerAndLoginWithKey>>;
  let grantId = '';

  beforeAll(async () => {
    owner = await registerAndLoginWithKey('emg_owner');
    contact = await registerAndLoginWithKey('emg_contact');
    outsider = await registerAndLoginWithKey('emg_outsider');
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { id: { in: [owner.userId, contact.userId, outsider.userId] } },
    });
  });

  it('enforces invitation, acceptance, confirmation, waiting period, cancellation, grant, and revocation', async () => {
    // Self-invite rejected
    const selfRes = await request(app)
      .post('/api/emergency/invite')
      .set('Cookie', owner.cookie)
      .send({ contactEmail: owner.email, waitingPeriodSeconds: 2 });
    expect(selfRes.status).toBe(400);

    // Owner invites contact with 1s waiting period (short test duration)
    const invRes = await request(app)
      .post('/api/emergency/invite')
      .set('Cookie', owner.cookie)
      .send({ contactEmail: contact.email, waitingPeriodSeconds: 1 });
    expect(invRes.status).toBe(201);
    expect(invRes.body.data.status).toBe('PENDING_ACCEPTANCE');
    grantId = invRes.body.data.id;

    // Duplicate invite rejected
    const dupRes = await request(app)
      .post('/api/emergency/invite')
      .set('Cookie', owner.cookie)
      .send({ contactEmail: contact.email, waitingPeriodSeconds: 10 });
    expect(dupRes.status).toBe(409);

    // Outsider cannot accept
    const badAcc = await request(app)
      .post(`/api/emergency/grants/${grantId}/accept`)
      .set('Cookie', outsider.cookie);
    expect(badAcc.status).toBe(403);

    // Owner cannot confirm before contact accepts
    const earlyConfirm = await request(app)
      .post(`/api/emergency/grants/${grantId}/confirm`)
      .set('Cookie', owner.cookie)
      .send({
        authorizedItemCount: 2,
        ephemeralPublicKey: crypto.randomBytes(65).toString('base64'),
        hkdfSalt: crypto.randomBytes(16).toString('base64'),
        iv: crypto.randomBytes(12).toString('base64'),
        encryptedPayload: crypto.randomBytes(80).toString('base64'),
        grantNonce: crypto.randomBytes(16).toString('hex'),
      });
    expect(earlyConfirm.status).toBe(400);

    // Contact accepts
    const accRes = await request(app)
      .post(`/api/emergency/grants/${grantId}/accept`)
      .set('Cookie', contact.cookie);
    expect(accRes.status).toBe(200);
    expect(accRes.body.data.status).toBe('ACCEPTED');

    // Owner confirms & encrypts 2 authorized items
    const confirmRes = await request(app)
      .post(`/api/emergency/grants/${grantId}/confirm`)
      .set('Cookie', owner.cookie)
      .send({
        authorizedItemCount: 2,
        ephemeralPublicKey: crypto.randomBytes(65).toString('base64'),
        hkdfSalt: crypto.randomBytes(16).toString('base64'),
        iv: crypto.randomBytes(12).toString('base64'),
        encryptedPayload: crypto.randomBytes(80).toString('base64'),
        grantNonce: crypto.randomBytes(16).toString('hex'),
      });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe('CONFIRMED');

    // Payload blocked while in CONFIRMED state
    const blocked1 = await request(app)
      .get(`/api/emergency/grants/${grantId}/payload`)
      .set('Cookie', contact.cookie);
    expect(blocked1.status).toBe(403);

    // Contact requests emergency access -> waiting period starts
    const reqRes = await request(app)
      .post(`/api/emergency/grants/${grantId}/request`)
      .set('Cookie', contact.cookie);
    expect(reqRes.status).toBe(200);
    expect(reqRes.body.data.status).toBe('REQUESTED');

    // Payload still blocked immediately before 1s elapses
    const blocked2 = await request(app)
      .get(`/api/emergency/grants/${grantId}/payload`)
      .set('Cookie', contact.cookie);
    expect(blocked2.status).toBe(403);

    // Owner cancels request -> returns to CONFIRMED
    const rejectRes = await request(app)
      .post(`/api/emergency/grants/${grantId}/reject`)
      .set('Cookie', owner.cookie);
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.status).toBe('CONFIRMED');

    // SecurityEvent logged for owner (EMERGENCY_ACCESS_REQUESTED + EMERGENCY_ACCESS_CANCELLED)
    const events = await prisma.securityEvent.findMany({ where: { userId: owner.userId } });
    expect(events.some((e) => e.eventType === 'EMERGENCY_ACCESS_REQUESTED')).toBe(true);
    expect(events.some((e) => e.eventType === 'EMERGENCY_ACCESS_CANCELLED')).toBe(true);

    // Contact requests again and waits 1.2s for waiting period completion
    await request(app)
      .post(`/api/emergency/grants/${grantId}/request`)
      .set('Cookie', contact.cookie);

    await new Promise((r) => setTimeout(r, 1200));

    // Outsider still blocked from payload
    const badFetch = await request(app)
      .get(`/api/emergency/grants/${grantId}/payload`)
      .set('Cookie', outsider.cookie);
    expect(badFetch.status).toBe(403);

    // Contact now receives GRANTED encrypted payload
    const fetchRes = await request(app)
      .get(`/api/emergency/grants/${grantId}/payload`)
      .set('Cookie', contact.cookie);
    expect(fetchRes.status).toBe(200);
    expect(fetchRes.body.data.status).toBe('GRANTED');
    expect(fetchRes.body.data.encryptedPayload).toBeTruthy();

    // Owner revokes -> payload nulled in DB and fetch rejected
    const revRes = await request(app)
      .post(`/api/emergency/grants/${grantId}/revoke`)
      .set('Cookie', owner.cookie);
    expect(revRes.status).toBe(200);
    expect(revRes.body.data.status).toBe('REVOKED');

    const dbGrant = await prisma.emergencyGrant.findUnique({ where: { id: grantId } });
    expect(dbGrant?.encryptedPayload).toBeNull();

    const afterRevFetch = await request(app)
      .get(`/api/emergency/grants/${grantId}/payload`)
      .set('Cookie', contact.cookie);
    expect(afterRevFetch.status).toBe(403);
  });
});

