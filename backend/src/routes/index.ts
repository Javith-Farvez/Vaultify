import { Router } from 'express';
import healthRoutes from './health.routes.js';
import authRoutes from './auth.routes.js';
import vaultRoutes from './vault.routes.js';
import userRoutes from './user.routes.js';
import securityRoutes from './security.routes.js';
import totpRoutes from './totp.routes.js';
import sharingRoutes from './sharing.routes.js';
import emergencyRoutes from './emergency.routes.js';
import attachmentRoutes from './attachment.routes.js';
import { NotFoundError } from '../utils/errors.js';

const router = Router();

// 1. Health route: GET /api/health
router.use('/health', healthRoutes);

// 2. Authentication: /api/auth/*
router.use('/auth', authRoutes);

// 3. Encrypted Vault Storage: /api/vault/*
router.use('/vault', vaultRoutes);

// 4. User Profile & Settings: /api/user/*
router.use('/user', userRoutes);

// 5. Security & Session Auditing: /api/security/*
router.use('/security', securityRoutes);

// 6. Two-Factor Authentication & Recovery Codes: /api/2fa/*
router.use('/2fa', totpRoutes);

// 7. Zero-Knowledge Password Sharing & ECDH Keys: /api/shares/*
router.use('/shares', sharingRoutes);

// 8. Emergency Access Grants: /api/emergency/*
router.use('/emergency', emergencyRoutes);

// 9. Encrypted File Attachments: /api/attachments/*
router.use('/attachments', attachmentRoutes);

// 404 handler for undefined endpoints under /api/*
router.use('*', (req, _res, next) => {
  next(new NotFoundError(`Endpoint ${req.method} ${req.originalUrl} not found`));
});

export default router;
