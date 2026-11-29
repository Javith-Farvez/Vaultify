import { Router } from 'express';
import { VaultController } from '../controllers/vault.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { updateVaultSchema } from '../validators/vault.validator.js';

const router = Router();

// All vault storage endpoints require an authenticated session
router.use(requireAuth);

router.get('/', VaultController.getVault);
router.put('/', validateBody(updateVaultSchema), VaultController.updateVault);
router.post('/', VaultController.initializeVault);

export default router;

