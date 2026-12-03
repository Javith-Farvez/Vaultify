import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller.js';
import { TotpController } from '../controllers/totp.controller.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { authRateLimiter } from '../middleware/rateLimit.middleware.js';
import {
  registerSchema,
  challengeRequestSchema,
  loginSchema,
  changeMasterPasswordSchema,
} from '../validators/auth.validator.js';

const router = Router();

// Public Authentication Endpoints (Rate Limited)
router.post(
  '/register',
  authRateLimiter,
  validateBody(registerSchema),
  AuthController.register
);

router.post(
  '/challenge',
  authRateLimiter,
  validateBody(challengeRequestSchema),
  AuthController.challenge
);

router.post(
  '/login',
  authRateLimiter,
  validateBody(loginSchema),
  AuthController.login
);

router.post(
  '/refresh',
  authRateLimiter,
  AuthController.refresh
);

router.post(
  '/logout',
  AuthController.logout
);

// Protected Authentication Endpoints
router.get(
  '/me',
  requireAuth,
  AuthController.me
);

router.post(
  '/change-password',
  authRateLimiter,
  requireAuth,
  validateBody(changeMasterPasswordSchema),
  AuthController.changePassword
);

// Two-Factor Authentication (TOTP & Recovery Codes)
router.post(
  '/2fa/setup',
  authRateLimiter,
  requireAuth,
  TotpController.setup
);

router.post(
  '/2fa/enable',
  authRateLimiter,
  requireAuth,
  TotpController.enable
);

router.post(
  '/2fa/disable',
  authRateLimiter,
  requireAuth,
  TotpController.disable
);

router.post(
  '/2fa/recovery/regenerate',
  authRateLimiter,
  requireAuth,
  TotpController.regenerateRecovery
);

export default router;

