import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createApp } from '../app.js';
import prisma from '../config/database.js';

const app = createApp();

describe('Phase 13 – Backend Extension Bearer Auth Lifecycle', () => {
  const email = `ext_auth_${Date.now()}@vaultify.test`;
  const authSalt = crypto.randomBytes(32).toString('base64');
  const authVerifier = crypto.randomBytes(32).toString('hex');
  let userId = '';

  beforeAll(async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Extension Tester',
      email,
      authSalt,
      authVerifier,
    });
    userId = reg.body.data.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: userId } });
  });

  it('issues token only to X-Vaultify-Client: browser-extension, authenticates vault, rotates, and revokes on Bearer logout', async () => {
    const chal1 = await request(app).post('/api/auth/challenge').send({ email });
    const resp1 = crypto
      .createHmac('sha256', authVerifier)
      .update(chal1.body.data.challenge)
      .digest('hex');

    // Standard web client does NOT receive raw token in JSON body
    const webLogin = await request(app).post('/api/auth/login').send({
      email,
      challenge: chal1.body.data.challenge,
      clientResponse: resp1,
    });
    expect(webLogin.status).toBe(200);
    expect(webLogin.body.data.token).toBeUndefined();

    // Extension client receives explicit raw session token for chrome.storage.session
    const chal2 = await request(app).post('/api/auth/challenge').send({ email });
    const resp2 = crypto
      .createHmac('sha256', authVerifier)
      .update(chal2.body.data.challenge)
      .digest('hex');

    const extLogin = await request(app)
      .post('/api/auth/login')
      .set('X-Vaultify-Client', 'browser-extension')
      .send({
        email,
        challenge: chal2.body.data.challenge,
        clientResponse: resp2,
      });
    expect(extLogin.status).toBe(200);
    const token1 = extLogin.body.data.token as string;
    expect(token1).toBeTruthy();

    // Fetch encrypted vault using Bearer token (no cookie)
    const vaultRes = await request(app)
      .get('/api/vault')
      .set('Authorization', `Bearer ${token1}`);
    expect(vaultRes.status).toBe(200);

    // Refresh rotates token cleanly
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Authorization', `Bearer ${token1}`)
      .set('X-Vaultify-Client', 'browser-extension');
    expect(refreshRes.status).toBe(200);
    const token2 = refreshRes.body.data.token as string;
    expect(token2).toBeTruthy();
    expect(token2).not.toBe(token1);

    // Old token invalidated immediately
    const oldTokenCheck = await request(app)
      .get('/api/vault')
      .set('Authorization', `Bearer ${token1}`);
    expect(oldTokenCheck.status).toBe(401);

    // Logout using Bearer token revokes session cleanly
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token2}`);
    expect(logoutRes.status).toBe(200);

    const postLogoutCheck = await request(app)
      .get('/api/vault')
      .set('Authorization', `Bearer ${token2}`);
    expect(postLogoutCheck.status).toBe(401);
  });
});

