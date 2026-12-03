import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../app.js';
import prisma from '../config/database.js';

const app = createApp();

async function createAuthedUser(prefix: string) {
  const email = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@vaultify.test`;
  const authSalt = crypto.randomBytes(32).toString('base64');
  const authVerifier = crypto.randomBytes(32).toString('hex');

  const reg = await request(app).post('/api/auth/register').send({
    name: `Attach ${prefix}`,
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

  return { userId, cookie: login.headers['set-cookie'][0] };
}

describe('Phase 12 – Backend Encrypted File Attachments API', () => {
  let alice: Awaited<ReturnType<typeof createAuthedUser>>;
  let bob: Awaited<ReturnType<typeof createAuthedUser>>;
  let attachmentId = '';

  beforeAll(async () => {
    alice = await createAuthedUser('att_alice');
    bob = await createAuthedUser('att_bob');
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { id: { in: [alice.userId, bob.userId] } },
    });
  });

  it('rejects unauthenticated requests, oversized blobs, and cross-user access while supporting encrypted CRUD', async () => {
    const unauth = await request(app).get('/api/attachments/item/item-1');
    expect(unauth.status).toBe(401);

    // Oversized blob (>700KB encryptedSizeBytes) rejected cleanly with 400
    const oversize = await request(app)
      .post('/api/attachments')
      .set('Cookie', alice.cookie)
      .send({
        vaultItemId: 'item-1',
        encryptedMetadata: crypto.randomBytes(64).toString('base64'),
        ciphertextBlob: crypto.randomBytes(64).toString('base64'),
        iv: crypto.randomBytes(12).toString('base64'),
        encryptedSizeBytes: 800_000,
      });
    expect(oversize.status).toBe(400);

    // Upload encrypted attachment
    const createRes = await request(app)
      .post('/api/attachments')
      .set('Cookie', alice.cookie)
      .send({
        vaultItemId: 'item-secret-1',
        encryptedMetadata: JSON.stringify({
          version: 1,
          iv: crypto.randomBytes(12).toString('base64'),
          ciphertext: crypto.randomBytes(64).toString('base64'),
        }),
        ciphertextBlob: crypto.randomBytes(128).toString('base64'),
        iv: crypto.randomBytes(12).toString('base64'),
        encryptedSizeBytes: 128,
      });

    expect(createRes.status).toBe(201);
    attachmentId = createRes.body.data.id;

    // List omits ciphertextBlob (downloads on demand)
    const listRes = await request(app)
      .get('/api/attachments/item/item-secret-1')
      .set('Cookie', alice.cookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].ciphertextBlob).toBeUndefined();

    // Cross-user isolation: Bob gets empty list and 403 on download/delete
    const bobList = await request(app)
      .get('/api/attachments/item/item-secret-1')
      .set('Cookie', bob.cookie);
    expect(bobList.status).toBe(200);
    expect(bobList.body.data).toHaveLength(0);

    const bobDl = await request(app)
      .get(`/api/attachments/${attachmentId}/download`)
      .set('Cookie', bob.cookie);
    expect(bobDl.status).toBe(403);

    const bobDel = await request(app)
      .delete(`/api/attachments/${attachmentId}`)
      .set('Cookie', bob.cookie);
    expect(bobDel.status).toBe(403);

    // Owner download returns full ciphertext
    const aliceDl = await request(app)
      .get(`/api/attachments/${attachmentId}/download`)
      .set('Cookie', alice.cookie);
    expect(aliceDl.status).toBe(200);
    expect(aliceDl.body.data.ciphertextBlob).toBeTruthy();

    // Owner delete removes row
    const aliceDel = await request(app)
      .delete(`/api/attachments/${attachmentId}`)
      .set('Cookie', alice.cookie);
    expect(aliceDel.status).toBe(200);

    const afterDel = await request(app)
      .get(`/api/attachments/${attachmentId}/download`)
      .set('Cookie', alice.cookie);
    expect(afterDel.status).toBe(404);
  });
});

