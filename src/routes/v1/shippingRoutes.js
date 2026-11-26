import { Router } from 'express';
import { listActiveGovernorates } from '../../controllers/shippingController.js';

const router = Router();

router.get('/governorates', listActiveGovernorates);

export default router;
