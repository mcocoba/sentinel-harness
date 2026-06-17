import { eq } from 'drizzle-orm';
import type { IngestJobPayload } from '@sentinel/core';
import { db, sources } from '@sentinel/db';
import { getCrawler, crawlModeFromEnv, type CrawlMode } from '../crawlers/index.js';
import { ingestDocument, type IngestResult } from './ingest.js';

export interface ScanSummary {
  sourceCode: string;
  discovered: number;
  /** Filled only when ingesting inline (REPL path). */
  results?: Array<{ externalId: string; title: string } & IngestResult>;
  /** Filled only when enqueueing (worker path). */
  enqueued?: number;
}

export interface ScanOptions {
  mode?: CrawlMode;
  /** When provided, discovered docs are enqueued instead of ingested inline. */
  enqueue?: (payload: IngestJobPayload) => Promise<void>;
}

/**
 * Scans one source: updates its health, discovers documents on the index and
 * either enqueues them (worker) or ingests them inline (REPL).
 */
export async function runDailyScan(sourceCode: string, opts: ScanOptions = {}): Promise<ScanSummary> {
  const mode = opts.mode ?? crawlModeFromEnv();
  const crawler = getCrawler(sourceCode);

  await db.update(sources).set({ status: 'scanning' }).where(eq(sources.code, sourceCode));

  try {
    const discovered = await crawler.discover(mode);

    if (opts.enqueue) {
      for (const doc of discovered) {
        await opts.enqueue({ sourceCode, ...doc });
      }
      await db
        .update(sources)
        .set({ status: 'ok', lastScanAt: new Date(), lastError: null })
        .where(eq(sources.code, sourceCode));
      return { sourceCode, discovered: discovered.length, enqueued: discovered.length };
    }

    const results: ScanSummary['results'] = [];
    for (const doc of discovered) {
      const result = await ingestDocument({ sourceCode, ...doc }, mode);
      results.push({ externalId: doc.externalId, title: doc.title, ...result });
    }
    await db
      .update(sources)
      .set({ status: 'ok', lastScanAt: new Date(), lastError: null })
      .where(eq(sources.code, sourceCode));
    return { sourceCode, discovered: discovered.length, results };
  } catch (err) {
    await db
      .update(sources)
      .set({ status: 'error', lastScanAt: new Date(), lastError: String(err) })
      .where(eq(sources.code, sourceCode));
    throw err;
  }
}
