import { Router } from 'express';
import { SharingController } from '../controllers/sharing.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { createShareSchema, registerKeysSchema } from '../validators/sharing.validator.js';

const router = Router();

router.use(requireAuth);

router.get('/keys/me', SharingController.getMyKeys);
router.put('/keys/me', validateBody(registerKeysSchema), SharingController.saveMyKeys);
router.get('/recipient-key', SharingController.getRecipientKey);

router.post('/', validateBody(createShareSchema), SharingController.createShare);
router.get('/sent', SharingController.listSent);
router.get('/received', SharingController.listReceived);
router.post('/:id/revoke', SharingController.revokeShare);
router.delete('/:id', SharingController.revokeShare);

export default router;

