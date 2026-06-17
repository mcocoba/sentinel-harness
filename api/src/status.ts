import { count, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { PipelineStatus } from '@sentinel/core';
import { db, documents, documentVersions, chunks, sources } from '@sentinel/db';

export async function getPipelineStatus(): Promise<PipelineStatus> {
  const [sourceRows, docsByStatus, [versionCount], [chunkCount], [embeddedChunkCount], recentDocs, jobRows] =
    await Promise.all([
      db.select().from(sources),
      db.select({ status: documents.status, n: count() }).from(documents).groupBy(documents.status),
      db.select({ n: count() }).from(documentVersions),
      db.select({ n: count() }).from(chunks),
      db.select({ n: count() }).from(chunks).where(isNotNull(chunks.embedding)),
      db
        .select({
          id: documents.id,
          externalId: documents.externalId,
          title: documents.title,
          status: documents.status,
          publishedAt: documents.publishedAt,
          firstSeenAt: documents.firstSeenAt,
        })
        .from(documents)
        .orderBy(desc(documents.firstSeenAt))
        .limit(10),
      queryJobCounts(),
    ]);

  const byStatus = Object.fromEntries(docsByStatus.map((r) => [r.status, r.n]));
  const totalDocs = docsByStatus.reduce((acc, r) => acc + r.n, 0);

  return {
    sources: sourceRows.map((s) => ({
      code: s.code,
      name: s.name,
      status: s.status,
      lastScanAt: s.lastScanAt?.toISOString() ?? null,
      lastError: s.lastError,
    })),
    counters: {
      documents: totalDocs,
      archived: (byStatus['archived'] ?? 0) + (byStatus['embedded'] ?? 0),
      embedded: byStatus['embedded'] ?? 0,
      versions: versionCount.n,
      chunks: chunkCount.n,
      embeddedChunks: embeddedChunkCount.n,
    },
    jobs: jobRows,
    recentDocuments: recentDocs.map((d) => ({
      id: d.id,
      externalId: d.externalId,
      title: d.title,
      status: d.status,
      publishedAt: d.publishedAt,
      firstSeenAt: d.firstSeenAt.toISOString(),
    })),
  };
}

async function queryJobCounts(): Promise<{ queued: number; active: number; failed: number }> {
  try {
    const rows = await db.execute<{ state: string; n: string }>(sql`
      select state, count(*) as n
      from pgboss.job
      where name in ('daily-scan', 'ingest-document')
      group by state
    `);
    const byState: Record<string, number> = {};
    for (const row of rows.rows) byState[row.state] = Number(row.n);
    return {
      queued: (byState['created'] ?? 0) + (byState['retry'] ?? 0),
      active: byState['active'] ?? 0,
      failed: byState['failed'] ?? 0,
    };
  } catch {
    // pgboss schema does not exist until the worker has started once.
    return { queued: 0, active: 0, failed: 0 };
  }
}
