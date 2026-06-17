import { defineConfig } from 'drizzle-kit';
import { loadEnv } from '@sentinel/core';

loadEnv();

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://sentinel:sentinel@localhost:5433/sentinel',
  },
});
