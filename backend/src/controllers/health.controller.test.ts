import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import prisma from '../config/database.js';
import { centralErrorMiddleware } from '../middleware/error.middleware.js';

describe('GET /api/health', () => {
  const app = createApp();

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should return 200 when database is connected without leaking sensitive secrets', async () => {
    vi.spyOn(prisma, '$queryRaw').mockResolvedValueOnce([{ '?column?': 1 }] as never);

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toBe('Vaultify API is running');
    expect(res.body.version).toBe('1.0.0');
    expect(res.body.database).toBe('connected');

    // Security verification: ensure sensitive details are NEVER exposed
    expect(res.body.databaseUrl).toBeUndefined();
    expect(res.body.DATABASE_URL).toBeUndefined();
    expect(res.body.sessionSecret).toBeUndefined();
    expect(res.headers['x-powered-by']).toBeUndefined(); // Helmet check
    // Render/load-balancer health probe must bypass rate limiting
    expect(res.headers['ratelimit-limit']).toBeUndefined();
  });

  it('should return 503 when database is unavailable without leaking sensitive secrets', async () => {
    vi.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error("Can't reach database server at localhost:5432"));

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.version).toBe('1.0.0');
    expect(res.body.database).toBe('unavailable');
    expect(JSON.stringify(res.body)).not.toContain('5432');
    expect(JSON.stringify(res.body)).not.toContain('localhost');
    expect(res.body.databaseUrl).toBeUndefined();
    expect(res.body.DATABASE_URL).toBeUndefined();
  });

  it('should return 503 DATABASE_UNAVAILABLE without exposing internal DB host/port on Prisma connection failures', () => {
    const err = new Error("Can't reach database server at `localhost`:`5432`");
    err.name = 'PrismaClientInitializationError';
    const jsonPayload: any = {};
    let statusCode = 0;
    const mockRes: any = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: unknown) {
        Object.assign(jsonPayload, body);
        return this;
      },
    };
    const mockReq: any = { originalUrl: '/api/vault', method: 'PUT' };

    centralErrorMiddleware(err, mockReq, mockRes, () => {});
    expect(statusCode).toBe(503);
    expect(jsonPayload.success).toBe(false);
    expect(jsonPayload.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(jsonPayload.error.message).not.toContain('5432');
    expect(jsonPayload.error.message).not.toContain('localhost');
  });

  it('should return 404 for unknown endpoints with structured error response', async () => {
    const res = await request(app).get('/api/unknown-endpoint-404');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
