// Reset the database to the DEMO seed: npm run seed (needs DATABASE_URL). Destroys existing data.
import { makeSeed } from '../src/core/seed';
import { getStore } from '../src/server/store';

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL first');
  const store = getStore();
  await store.load(); // runs migrations
  await store.commit(null, makeSeed(new Date()), { replace: true });
  console.log('DEMO data seeded.');
  process.exit(0);
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
