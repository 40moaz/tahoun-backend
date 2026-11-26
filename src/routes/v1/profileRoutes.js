import { Router } from 'express';
import {
  changePassword,
  getProfile,
  updateProfile,
} from '../../controllers/profileController.js';
import { requireAuth } from '../../middlewares/auth.js';
import { validate } from '../../middlewares/validate.js';
import {
  changePasswordSchema,
  updateProfileSchema,
} from '../../validators/profileValidators.js';

const router = Router();

router.use(requireAuth);

router.get('/', getProfile);
router.patch('/', validate(updateProfileSchema), updateProfile);
router.patch('/password', validate(changePasswordSchema), changePassword);

export default router;
