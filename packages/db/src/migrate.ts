import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db, closeDb } from './client.js';

async function main(): Promise<void> {
  await migrate(db, { migrationsFolder: new URL('../drizzle', import.meta.url).pathname });
  console.log('Migrations applied.');
}

main()
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
