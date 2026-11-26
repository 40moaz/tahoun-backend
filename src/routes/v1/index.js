import { Router } from 'express';
import adminRoutes from './adminRoutes.js';
import authRoutes from './authRoutes.js';
import cartRoutes from './cartRoutes.js';
import catalogRoutes from './catalogRoutes.js';
import healthRoutes from './healthRoutes.js';
import orderRoutes from './orderRoutes.js';
import profileRoutes from './profileRoutes.js';
import shippingRoutes from './shippingRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/profile', profileRoutes);
router.use('/', catalogRoutes); // /categories & /products
router.use('/shipping', shippingRoutes);
router.use('/cart', cartRoutes);
router.use('/orders', orderRoutes);
router.use('/admin', adminRoutes);

export default router;
