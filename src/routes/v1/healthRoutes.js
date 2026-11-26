import { Router } from 'express';
import { getDatabaseStatus } from '../../config/db.js';
import { env } from '../../config/env.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = getDatabaseStatus();
  res.status(200).json({
    ok: true,
    service: 'Tahoun Store Backend API',
    version: '1.0.0',
    environment: env.NODE_ENV,
    database: db,
    timestamp: new Date().toISOString(),
  });
});

export default router;
