import { Router } from 'express';
import { TotpController } from '../controllers/totp.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { authRateLimiter } from '../middleware/rateLimit.middleware.js';

const router = Router();

router.post('/setup', authRateLimiter, requireAuth, TotpController.setup);
router.post(
  '/verify',
  authRateLimiter,
  (req, res, next) => {
    if (req.body?.twoFactorToken) return next();
    return requireAuth(req, res, next);
  },
  TotpController.verify
);
router.post('/disable', authRateLimiter, requireAuth, TotpController.disable);
router.post(
  '/recovery/verify',
  authRateLimiter,
  (req, res, next) => {
    if (req.body?.twoFactorToken) return next();
    return requireAuth(req, res, next);
  },
  TotpController.verifyRecovery
);
router.post('/recovery/regenerate', authRateLimiter, requireAuth, TotpController.regenerateRecovery);

export default router;

