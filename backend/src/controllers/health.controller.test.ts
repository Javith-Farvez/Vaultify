import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';

describe('GET /api/health', () => {
  const app = createApp();

  it('should return 200 and operational health metadata without leaking sensitive secrets', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Vaultify API is running');
    expect(res.body.version).toBe('1.0.0');

    // Security verification: ensure sensitive details are NEVER exposed
    expect(res.body.databaseUrl).toBeUndefined();
    expect(res.body.DATABASE_URL).toBeUndefined();
    expect(res.body.sessionSecret).toBeUndefined();
    expect(res.headers['x-powered-by']).toBeUndefined(); // Helmet check
  });

  it('should return 404 for unknown endpoints with structured error response', async () => {
    const res = await request(app).get('/api/unknown-endpoint-404');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
