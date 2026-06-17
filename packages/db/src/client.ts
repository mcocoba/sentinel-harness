import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { loadEnv } from '@sentinel/core';
import * as schema from './schema.js';

loadEnv();

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ?? 'postgres://sentinel:sentinel@localhost:5433/sentinel',
});

export const db = drizzle(pool, { schema });

export async function closeDb(): Promise<void> {
  await pool.end();
}
