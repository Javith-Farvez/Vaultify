import { Router } from 'express';
import { UserController } from '../controllers/user.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

// All user profile endpoints require authentication
router.use(requireAuth);

router.get('/profile', UserController.getProfile);
router.put('/profile', UserController.updateProfile);
router.get('/security', UserController.getSecurityOverview);
router.get('/notifications/preferences', UserController.getNotificationPreferences);
router.put('/notifications/preferences', UserController.updateNotificationPreferences);

export default router;

