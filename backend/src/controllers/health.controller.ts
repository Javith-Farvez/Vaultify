import { Request, Response } from 'express';

/**
 * Health Check Controller
 * Section 5: GET /api/health
 *
 * Expected Response:
 * {
 *   "success": true,
 *   "message": "Vaultify API is running",
 *   "version": "1.0.0"
 * }
 */
export const getHealthStatus = (_req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    message: 'Vaultify API is running',
    version: '1.0.0',
  });
};
