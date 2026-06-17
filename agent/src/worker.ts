import './llm-sink.js';
import PgBoss from 'pg-boss';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { IngestJobPayloadSchema, QUEUES, WORKER_HEARTBEAT_MS, loadEnv } from '@sentinel/core';
import { closeDb, db, sources, workerHeartbeat } from '@sentinel/db';
import { getCrawler } from './crawlers/index.js';
import { analyzeDocument } from './pipeline/analyze.js';
import { ingestDocument } from './pipeline/ingest.js';
import { runDailyScan } from './pipeline/scan.js';

loadEnv();

async function main(): Promise<void> {
  const boss = new PgBoss(process.env.DATABASE_URL!);
  boss.on('error', (err) => console.error('[pg-boss]', err));
  await boss.start();

  // Liveness signal the API/web reads to tell whether this process is alive.
  const beat = async (): Promise<void> => {
    await db
      .insert(workerHeartbeat)
      .values({ id: 'worker', pid: process.pid })
      .onConflictDoUpdate({
        target: workerHeartbeat.id,
        set: { lastBeatAt: new Date(), pid: process.pid },
      });
  };
  await beat();
  const heartbeat = setInterval(() => void beat().catch((err) => console.error('[heartbeat]', err)), WORKER_HEARTBEAT_MS);
  heartbeat.unref();

  // createQueue is a no-op on existing queues, so updateQueue keeps option
  // changes (like the expireInSeconds guard against stuck jobs) in sync.
  const ensureQueue = async (options: PgBoss.Queue): Promise<void> => {
    await boss.createQueue(options.name, options);
    await boss.updateQueue(options.name, options);
  };

  await ensureQueue({
    name: QUEUES.DAILY_SCAN,
    expireInSeconds: 600,
  });
  await ensureQueue({
    name: QUEUES.INGEST_DOCUMENT,
    retryLimit: 3,
    retryDelay: 30,
    retryBackoff: true,
    expireInSeconds: 180,
  });
  await ensureQueue({
    name: QUEUES.ANALYZE_DOCUMENT,
    retryLimit: 1,
    expireInSeconds: 600,
  });

  const cron = process.env.DAILY_SCAN_CRON ?? '30 6 * * *';
  const tz = process.env.TZ_CRON ?? 'America/Mexico_City';
  await boss.schedule(QUEUES.DAILY_SCAN, cron, {}, { tz });
  console.log(`[worker] cron '${cron}' (${tz}) registered for ${QUEUES.DAILY_SCAN}`);

  await boss.work(QUEUES.DAILY_SCAN, async ([job]) => {
    // Empty payload (cron) scans every enabled source; an explicit { sourceCode }
    // (from the admin "scan" button) targets one source even if disabled.
    const data = (job.data ?? {}) as { sourceCode?: string };
    const targets = data.sourceCode
      ? await db.select().from(sources).where(eq(sources.code, data.sourceCode))
      : await db.select().from(sources).where(eq(sources.enabled, true));
    console.log(`[worker] daily-scan ${job.id} started (${targets.length} source(s))`);

    for (const source of targets) {
      try {
        getCrawler(source.code); // sources without a crawler module cannot be scanned
      } catch {
        await db
          .update(sources)
          .set({ status: 'error', lastScanAt: new Date(), lastError: 'No crawler registered for this source' })
          .where(eq(sources.code, source.code));
        console.warn(`[worker] daily-scan ${job.id} [${source.code}]: skipped — no crawler registered`);
        continue;
      }
      const summary = await runDailyScan(source.code, {
        enqueue: async (payload) => {
          await boss.send(QUEUES.INGEST_DOCUMENT, payload, {
            singletonKey: `${payload.sourceCode}:${payload.externalId}`,
          });
        },
      });
      console.log(
        `[worker] daily-scan ${job.id} [${source.code}]: ${summary.discovered} discovered, ${summary.enqueued} enqueued`,
      );
    }
  });

  await boss.work(QUEUES.INGEST_DOCUMENT, async ([job]) => {
    const payload = IngestJobPayloadSchema.parse(job.data);
    const result = await ingestDocument(payload);
    console.log(`[worker] ingest ${payload.sourceCode}:${payload.externalId} → ${result.outcome}`);
    // A content change on a known document is THE alert trigger: analyze it
    // without human intervention. First ingests (baseline) stay manual.
    if (result.outcome === 'new_version') {
      await boss.send(
        QUEUES.ANALYZE_DOCUMENT,
        { documentId: result.documentId },
        { singletonKey: `analyze:${result.documentId}:v${result.versionNumber}` },
      );
      console.log(`[worker] change detected → analysis queued for ${result.documentId}`);
    }
  });
  await boss.work(QUEUES.ANALYZE_DOCUMENT, async ([job]) => {
    const payload = z.object({ documentId: z.string() }).parse(job.data);
    const result = await analyzeDocument(payload.documentId);
    console.log(`[worker] analyze ${payload.documentId} → run ${result.runId}`);
  });

  console.log('[worker] listening for jobs');

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[worker] ${signal} received, shutting down`);
    clearInterval(heartbeat);
    // Drop the liveness row so the web reflects "down" immediately on a clean stop
    // instead of waiting for the staleness window to elapse.
    await db.delete(workerHeartbeat).where(eq(workerHeartbeat.id, 'worker')).catch(() => {});
    await boss.stop({ graceful: true, timeout: 10_000 });
    const { closeSharedBrowser } = await import('./crawlers/fetch.js');
    await closeSharedBrowser();
    await closeDb();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[worker] fatal:', err);
  process.exit(1);
});
