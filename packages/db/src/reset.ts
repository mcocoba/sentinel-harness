import { sql } from 'drizzle-orm';
import { db, closeDb } from './client.js';

/**
 * Data reset: clears ALL pipeline + observability data so the demo can be run
 * from scratch, while KEEPING configuration (sources and companies) and the
 * schema. For a schema-level wipe, recreate the Postgres volume instead:
 *   docker compose down -v && pnpm db:up && pnpm db:migrate && pnpm seed
 *
 * Note: content-addressed evidence snapshots under ./data/storage are NOT
 * deleted (they are immutable and reused by hash on re-ingest). Remove them
 * manually for a fully clean slate.
 */
async function main(): Promise<void> {
  // CASCADE + explicit list: order-independent, and verdicts/analyses/etc. that
  // reference companies are children, so companies and sources survive.
  await db.execute(sql`
    truncate table
      verdicts, analyses, validations, agent_steps, agent_runs, llm_calls,
      chunks, document_versions, documents
    cascade
  `);
  console.log('Cleared pipeline data (documents → verdicts, runs, telemetry).');

  // The pg-boss schema only exists once the worker has started; clearing it
  // drops any queued/archived jobs so stale scans do not re-fire after a reset.
  await db
    .execute(
      sql`do $$ begin
        if exists (select 1 from information_schema.schemata where schema_name = 'pgboss') then
          truncate table pgboss.job cascade;
        end if;
      end $$;`,
    )
    .then(() => console.log('Cleared pg-boss job queue.'))
    .catch(() => console.log('pg-boss schema not present — skipped.'));

  console.log('Reset done. Configuration kept: run nothing else, or re-point a source in /fuentes.');
}

main()
  .catch((err) => {
    console.error('Reset failed:', err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
