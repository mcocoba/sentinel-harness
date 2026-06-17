import { sql } from 'drizzle-orm';
import type PgBoss from 'pg-boss';
import { QUEUES, WORKER_HEARTBEAT_STALE_MS, type WorkerStatus } from '@sentinel/core';
import { db, workerHeartbeat } from '@sentinel/db';

const QUEUE_NAMES = [QUEUES.DAILY_SCAN, QUEUES.INGEST_DOCUMENT, QUEUES.ANALYZE_DOCUMENT];

export class JobNotFoundError extends Error {}

/** Worker liveness (from the heartbeat row) + per-queue job counts + recent failures. */
export async function getWorkerStatus(): Promise<WorkerStatus> {
  const beatRow = await db.query.workerHeartbeat.findFirst({
    where: (t, { eq }) => eq(t.id, 'worker'),
  });

  let worker: WorkerStatus['worker'] = {
    alive: false,
    pid: null,
    startedAt: null,
    lastBeatAt: null,
    secondsSinceBeat: null,
  };
  if (beatRow) {
    const sinceMs = Date.now() - beatRow.lastBeatAt.getTime();
    worker = {
      alive: sinceMs <= WORKER_HEARTBEAT_STALE_MS,
      pid: beatRow.pid,
      startedAt: beatRow.startedAt.toISOString(),
      lastBeatAt: beatRow.lastBeatAt.toISOString(),
      secondsSinceBeat: Math.round(sinceMs / 1000),
    };
  }

  const { queues, recentFailed } = await queryJobs();
  return { worker, queues, recentFailed };
}

async function queryJobs(): Promise<Pick<WorkerStatus, 'queues' | 'recentFailed'>> {
  try {
    const names = sql.join(QUEUE_NAMES.map((n) => sql`${n}`), sql`, `);
    const counts = await db.execute<{ name: string; state: string; n: string }>(sql`
      select name, state, count(*)::int as n
      from pgboss.job
      where name in (${names})
      group by name, state
    `);
    const byQueue = new Map<string, Record<string, number>>();
    for (const r of counts.rows) {
      const bucket = byQueue.get(r.name) ?? {};
      bucket[r.state] = Number(r.n);
      byQueue.set(r.name, bucket);
    }
    const queues = QUEUE_NAMES.map((name) => {
      const b = byQueue.get(name) ?? {};
      return {
        name,
        created: b['created'] ?? 0,
        active: b['active'] ?? 0,
        retry: b['retry'] ?? 0,
        completed: b['completed'] ?? 0,
        failed: b['failed'] ?? 0,
      };
    });

    const failed = await db.execute<{
      id: string;
      name: string;
      source_code: string | null;
      external_id: string | null;
      failed_at: string | null;
      message: string | null;
    }>(sql`
      select id, name,
             data->>'sourceCode' as source_code,
             data->>'externalId' as external_id,
             completed_on as failed_at,
             left(coalesce(output->>'message', output::text), 300) as message
      from pgboss.job
      where state = 'failed'
      order by completed_on desc nulls last
      limit 25
    `);
    const recentFailed = failed.rows.map((r) => ({
      id: r.id,
      name: r.name,
      sourceCode: r.source_code,
      externalId: r.external_id,
      failedAt: r.failed_at ? new Date(r.failed_at).toISOString() : null,
      error: r.message,
    }));

    return { queues, recentFailed };
  } catch {
    // pgboss schema does not exist until the worker has started once.
    const queues = QUEUE_NAMES.map((name) => ({ name, created: 0, active: 0, retry: 0, completed: 0, failed: 0 }));
    return { queues, recentFailed: [] };
  }
}

/** Re-enqueue a failed job by resending its original payload to the same queue. */
export async function retryJob(boss: PgBoss, jobId: string): Promise<string | null> {
  const rows = await db.execute<{ name: string; data: unknown }>(sql`
    select name, data from pgboss.job where id = ${jobId} limit 1
  `);
  const job = rows.rows[0];
  if (!job) throw new JobNotFoundError(`Job not found: ${jobId}`);
  await boss.createQueue(job.name);
  return boss.send(job.name, (job.data ?? {}) as object);
}

/** Cancel a pending/active job so it stops being retried. */
export async function cancelJob(boss: PgBoss, jobId: string): Promise<void> {
  const rows = await db.execute<{ name: string }>(sql`
    select name from pgboss.job where id = ${jobId} limit 1
  `);
  const job = rows.rows[0];
  if (!job) throw new JobNotFoundError(`Job not found: ${jobId}`);
  await boss.cancel(job.name, jobId);
}
