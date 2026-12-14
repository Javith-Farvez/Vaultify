import { Request, Response } from 'express';
import prisma from '../config/database.js';

/**
 * Health Check Controller
 * Section 5: GET /api/health
 *
 * Returns HTTP 200 when operational and HTTP 503 when PostgreSQL is unavailable
 * so load balancers and orchestrators stop routing traffic to disconnected instances.
 */
export const getHealthStatus = async (_req: Request, res: Response): Promise<void> => {
  let database: 'connected' | 'unavailable' = 'unavailable';
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('DB health timeout')), 1500)),
    ]);
    database = 'connected';
  } catch {
    database = 'unavailable';
  }

  const isHealthy = database === 'connected';
  res.status(isHealthy ? 200 : 503).json({
    success: isHealthy,
    message: isHealthy
      ? 'Vaultify API is running'
      : 'Vaultify API is running, but database is unavailable',
    version: '1.0.0',
    database,
  });
};
