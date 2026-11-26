import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { seedDatabase } from './seedDatabase.js';

async function main() {
  try {
    await connectDatabase();
    const summary = await seedDatabase();
    console.log('✅ Production database initialized successfully:', summary);
    await disconnectDatabase();
    process.exit(0);
  } catch (err) {
    console.error('❌ Database initialization failed:', err.message || err);
    await disconnectDatabase().catch(() => {});
    process.exit(1);
  }
}

main();
