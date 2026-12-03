import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../app.js';
import prisma from '../config/database.js';

const app = createApp();

async function registerAndLogin(prefix: string) {
  const email = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@vaultify.test`;
  const authSalt = crypto.randomBytes(32).toString('base64');
  const authVerifier = crypto.randomBytes(32).toString('hex');

  const reg = await request(app).post('/api/auth/register').send({
    name: `Share ${prefix}`,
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
  return { userId, email, cookie };
}

function makeFakeKeyPayload() {
  const pub = crypto.randomBytes(65).toString('base64');
  const keyFingerprint = crypto.createHash('sha256').update(Buffer.from(pub, 'base64')).digest('hex');
  return {
    ecdhPublicKey: pub,
    encryptedEcdhPrivateKey: JSON.stringify({
      version: 1,
      iv: crypto.randomBytes(12).toString('base64'),
      ciphertext: crypto.randomBytes(96).toString('base64'),
    }),
    keyFingerprint,
  };
}

describe('Phase 12 – Backend Zero-Knowledge Password Sharing & Key Exchange API', () => {
  let alice: Awaited<ReturnType<typeof registerAndLogin>>;
  let bob: Awaited<ReturnType<typeof registerAndLogin>>;
  let charlie: Awaited<ReturnType<typeof registerAndLogin>>;
  let createdShareId = '';

  beforeAll(async () => {
    alice = await registerAndLogin('alice');
    bob = await registerAndLogin('bob');
    charlie = await registerAndLogin('charlie');
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { id: { in: [alice.userId, bob.userId, charlie.userId] } },
    });
  });

  it('rejects unauthenticated access to sharing endpoints', async () => {
    const res = await request(app).get('/api/shares/sent');
    expect(res.status).toBe(401);
  });

  it('registers ECDH public key & encrypted private key, blocks uninitialized/self recipients', async () => {
    // Charlie has not registered keys yet -> lookup by Alice should fail cleanly
    const uninitRes = await request(app)
      .get(`/api/shares/recipient-key?email=${encodeURIComponent(charlie.email)}`)
      .set('Cookie', alice.cookie);
    expect(uninitRes.status).toBe(400);

    // Self-lookup rejected
    const selfRes = await request(app)
      .get(`/api/shares/recipient-key?email=${encodeURIComponent(alice.email)}`)
      .set('Cookie', alice.cookie);
    expect(selfRes.status).toBe(400);

    // Missing user -> 404
    const missingRes = await request(app)
      .get('/api/shares/recipient-key?email=nobody@vaultify.test')
      .set('Cookie', alice.cookie);
    expect(missingRes.status).toBe(404);

    // Alice & Bob register keys
    const aliceKeys = makeFakeKeyPayload();
    const bobKeys = makeFakeKeyPayload();

    const putA = await request(app)
      .put('/api/shares/keys/me')
      .set('Cookie', alice.cookie)
      .send(aliceKeys);
    expect(putA.status).toBe(200);

    const putB = await request(app)
      .put('/api/shares/keys/me')
      .set('Cookie', bob.cookie)
      .send(bobKeys);
    expect(putB.status).toBe(200);

    const getA = await request(app).get('/api/shares/keys/me').set('Cookie', alice.cookie);
    expect(getA.status).toBe(200);
    expect(getA.body.data.initialized).toBe(true);
    expect(getA.body.data.ecdhPublicKey).toBe(aliceKeys.ecdhPublicKey);

    const lookupB = await request(app)
      .get(`/api/shares/recipient-key?email=${encodeURIComponent(bob.email)}`)
      .set('Cookie', alice.cookie);
    expect(lookupB.status).toBe(200);
    expect(lookupB.body.data.ecdhPublicKey).toBe(bobKeys.ecdhPublicKey);
    expect(lookupB.body.data.encryptedEcdhPrivateKey).toBeUndefined();
  });

  it('creates an encrypted share, enforces isolation & expiration, and scrubs ciphertext on revoke', async () => {
    const shareRes = await request(app)
      .post('/api/shares')
      .set('Cookie', alice.cookie)
      .send({
        recipientEmail: bob.email,
        vaultItemId: 'item-aws-prod-1',
        ephemeralPublicKey: crypto.randomBytes(65).toString('base64'),
        hkdfSalt: crypto.randomBytes(16).toString('base64'),
        iv: crypto.randomBytes(12).toString('base64'),
        ciphertext: crypto.randomBytes(64).toString('base64'),
        shareNonce: crypto.randomBytes(16).toString('hex'),
        senderSummaryBlob: crypto.randomBytes(48).toString('base64'),
        expiresInHours: 24,
      });

    expect(shareRes.status).toBe(201);
    expect(shareRes.body.data.status).toBe('active');
    createdShareId = shareRes.body.data.id;

    // Sent list shows active share for Alice
    const sentRes = await request(app).get('/api/shares/sent').set('Cookie', alice.cookie);
    expect(sentRes.status).toBe(200);
    expect(sentRes.body.data.some((s: any) => s.id === createdShareId && s.status === 'active')).toBe(
      true
    );

    // Charlie sees NO shares
    const charlieRecv = await request(app).get('/api/shares/received').set('Cookie', charlie.cookie);
    expect(charlieRecv.status).toBe(200);
    expect(charlieRecv.body.data).toHaveLength(0);

    // Bob sees active share WITH encrypted payload
    const bobRecv = await request(app).get('/api/shares/received').set('Cookie', bob.cookie);
    expect(bobRecv.status).toBe(200);
    expect(bobRecv.body.data[0].id).toBe(createdShareId);
    expect(bobRecv.body.data[0].status).toBe('active');
    expect(bobRecv.body.data[0].ciphertext).toBeTruthy();

    // Bob or Charlie cannot revoke Alice's share (403 Forbidden)
    const bobRevoke = await request(app)
      .post(`/api/shares/${createdShareId}/revoke`)
      .set('Cookie', bob.cookie);
    expect(bobRevoke.status).toBe(403);

    // Expired share returns status: 'expired' and omits ciphertext
    const expiredShare = await prisma.credentialShare.create({
      data: {
        senderId: alice.userId,
        recipientId: bob.userId,
        vaultItemId: 'item-expired',
        ephemeralPublicKey: 'ephem',
        hkdfSalt: 'salt123456789012',
        iv: 'iv123456789012',
        ciphertext: 'should-not-be-served',
        shareNonce: 'nonce123456789012',
        senderSummaryBlob: 'summary-blob-123456',
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const bobAfterExp = await request(app).get('/api/shares/received').set('Cookie', bob.cookie);
    const expRow = bobAfterExp.body.data.find((s: any) => s.id === expiredShare.id);
    expect(expRow.status).toBe('expired');
    expect(expRow.ciphertext).toBeNull();

    // Alice revokes active share -> DB ciphertext cleared, Bob receives null ciphertext
    const aliceRevoke = await request(app)
      .post(`/api/shares/${createdShareId}/revoke`)
      .set('Cookie', alice.cookie);
    expect(aliceRevoke.status).toBe(200);
    expect(aliceRevoke.body.data.status).toBe('revoked');

    const bobAfterRevoke = await request(app).get('/api/shares/received').set('Cookie', bob.cookie);
    const revRow = bobAfterRevoke.body.data.find((s: any) => s.id === createdShareId);
    expect(revRow.status).toBe('revoked');
    expect(revRow.ciphertext).toBeNull();

    const dbRow = await prisma.credentialShare.findUnique({ where: { id: createdShareId } });
    expect(dbRow?.ciphertext).toBe('');
  });
});

