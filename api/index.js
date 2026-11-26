import app from '../src/app.js';
import { connectDatabase } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { seedDatabase } from '../src/seed/seedDatabase.js';

let seedPromise = null;

export default async function handler(req, res) {
  try {
    await connectDatabase();

    if (env.AUTO_SEED) {
      if (!seedPromise) {
        seedPromise = seedDatabase().catch((error) => {
          seedPromise = null;
          throw error;
        });
      }
      await seedPromise;
    }

    return app(req, res);
  } catch (error) {
    console.error('❌ Vercel API initialization failed:', error);
    return res.status(503).json({
      ok: false,
      error: error?.message || 'Service temporarily unavailable.',
    });
  }
}
