import { Router } from 'express';
import { SecurityController } from '../controllers/security.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

// All security management endpoints require authentication
router.use(requireAuth);

router.get('/sessions', SecurityController.getSessions);
router.delete('/sessions/:id', SecurityController.revokeSession);
router.get('/events', SecurityController.getSecurityEvents);

export default router;

