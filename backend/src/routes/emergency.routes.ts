import { Router } from 'express';
import { EmergencyController } from '../controllers/emergency.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import {
  confirmEmergencyGrantSchema,
  inviteEmergencyContactSchema,
} from '../validators/emergency.validator.js';

const router = Router();

router.use(requireAuth);

router.post('/invite', validateBody(inviteEmergencyContactSchema), EmergencyController.invite);
router.get('/owned', EmergencyController.listOwned);
router.get('/received', EmergencyController.listReceived);
router.post('/grants/:id/accept', EmergencyController.accept);
router.post(
  '/grants/:id/confirm',
  validateBody(confirmEmergencyGrantSchema),
  EmergencyController.confirm
);
router.post('/grants/:id/request', EmergencyController.requestAccess);
router.post('/grants/:id/approve', EmergencyController.approve);
router.post('/grants/:id/reject', EmergencyController.reject);
router.post('/grants/:id/revoke', EmergencyController.revoke);
router.delete('/grants/:id', EmergencyController.revoke);
router.get('/grants/:id/payload', EmergencyController.fetchPayload);

export default router;

