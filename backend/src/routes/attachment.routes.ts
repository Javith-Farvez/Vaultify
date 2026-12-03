import { Router } from 'express';
import { AttachmentController } from '../controllers/attachment.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { createAttachmentSchema } from '../validators/attachment.validator.js';

const router = Router();

router.use(requireAuth);

router.post('/', validateBody(createAttachmentSchema), AttachmentController.create);
router.get('/item/:vaultItemId', AttachmentController.listByItem);
router.get('/:id/download', AttachmentController.download);
router.delete('/:id', AttachmentController.remove);

export default router;

