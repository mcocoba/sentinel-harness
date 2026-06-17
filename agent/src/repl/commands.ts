import { desc, eq, count, or, sql } from 'drizzle-orm';
import { db, documents, documentVersions, chunks, sources } from '@sentinel/db';
import { crawlModeFromEnv, listCrawlers } from '../crawlers/index.js';
import { runDailyScan } from '../pipeline/scan.js';

export interface ReplCommand {
  name: string;
  description: string;
  run(args: string[]): Promise<void>;
}

const runDailyScanCmd: ReplCommand = {
  name: 'run daily-scan',
  description: 'Scan the DOF (mode from CRAWL_MODE; --live / --fixtures to override) and ingest inline',
  async run(args) {
    const mode = args.includes('--live') ? 'live' : args.includes('--fixtures') ? 'fixtures' : crawlModeFromEnv();
    const sourceArg = args.find((a) => !a.startsWith('--'));
    const crawlers = sourceArg
      ? listCrawlers().filter((c) => c.sourceCode === sourceArg)
      : listCrawlers();
    for (const crawler of crawlers) {
      console.log(`Scanning ${crawler.sourceCode} (mode=${mode})...`);
      const summary = await runDailyScan(crawler.sourceCode, { mode });
      console.log(`Discovered: ${summary.discovered}`);
      for (const r of summary.results ?? []) {
        const extra =
          r.outcome === 'unchanged' ? '' : ` (v${r.versionNumber}, ${r.chunkCount} chunks)`;
        console.log(`  [${r.outcome}]${extra} ${r.externalId} — ${r.title.slice(0, 90)}`);
      }
      const outcomes = (summary.results ?? []).reduce<Record<string, number>>((acc, r) => {
        acc[r.outcome] = (acc[r.outcome] ?? 0) + 1;
        return acc;
      }, {});
      console.log(
        `Summary [${crawler.sourceCode}]: ${Object.entries(outcomes)
          .map(([k, v]) => `${v} ${k}`)
          .join(', ') || 'nothing ingested'}`,
      );
    }
  },
};

const showSources: ReplCommand = {
  name: 'show sources',
  description: 'List monitored sources with health',
  async run() {
    const rows = await db.select().from(sources);
    console.table(
      rows.map((s) => ({
        code: s.code,
        name: s.name,
        status: s.status,
        lastScanAt: s.lastScanAt?.toISOString() ?? '—',
        lastError: s.lastError ?? '—',
      })),
    );
  },
};

const showDocuments: ReplCommand = {
  name: 'show documents',
  description: 'List documents (optional: limit, default 20)',
  async run(args) {
    const limit = Number(args[0] ?? 20);
    const rows = await db
      .select({
        id: documents.id,
        externalId: documents.externalId,
        title: documents.title,
        status: documents.status,
        publishedAt: documents.publishedAt,
        versions: count(documentVersions.id),
      })
      .from(documents)
      .leftJoin(documentVersions, eq(documentVersions.documentId, documents.id))
      .groupBy(documents.id)
      .orderBy(desc(documents.firstSeenAt))
      .limit(limit);
    console.table(
      rows.map((d) => ({
        id: d.id.slice(0, 8),
        externalId: d.externalId,
        title: d.title.length > 70 ? `${d.title.slice(0, 67)}...` : d.title,
        status: d.status,
        publishedAt: d.publishedAt ?? '—',
        versions: d.versions,
      })),
    );
  },
};

const inspectDocument: ReplCommand = {
  name: 'inspect document',
  description: 'Show a document in detail: inspect document <id|externalId>',
  async run(args) {
    const ref = args[0];
    if (!ref) {
      console.log('Usage: inspect document <id|externalId>');
      return;
    }
    const isUuid = /^[0-9a-f]{8}-/.test(ref);
    const doc = await db.query.documents.findFirst({
      where: isUuid
        ? eq(documents.id, ref)
        : or(eq(documents.externalId, ref), sql`${documents.id}::text LIKE ${ref + '%'}`),
    });
    if (!doc) {
      console.log(`Document not found: ${ref}`);
      return;
    }

    console.log(`\nTitle:       ${doc.title}`);
    console.log(`External ID: ${doc.externalId}`);
    console.log(`URL:         ${doc.url}`);
    console.log(`Status:      ${doc.status}`);
    console.log(`Published:   ${doc.publishedAt ?? '—'}`);
    console.log(`Hash:        ${doc.contentHash}`);
    console.log(`Snapshot:    ${doc.storageKey}`);
    console.log(`First seen:  ${doc.firstSeenAt.toISOString()}`);

    const versions = await db.query.documentVersions.findMany({
      where: eq(documentVersions.documentId, doc.id),
      orderBy: (v, { asc }) => [asc(v.versionNumber)],
    });
    console.log(`\nVersions (${versions.length}):`);
    for (const v of versions) {
      const [chunkCount] = await db
        .select({ n: count() })
        .from(chunks)
        .where(eq(chunks.documentVersionId, v.id));
      console.log(`  v${v.versionNumber}  hash=${v.contentHash.slice(0, 16)}…  chunks=${chunkCount.n}  ${v.createdAt.toISOString()}`);
    }

    const last = versions[versions.length - 1];
    if (last) {
      const firstChunk = await db.query.chunks.findFirst({
        where: eq(chunks.documentVersionId, last.id),
        orderBy: (c, { asc }) => [asc(c.chunkIndex)],
      });
      if (firstChunk) {
        console.log(`\nFirst chunk preview (${firstChunk.embeddingModel}):`);
        console.log(`  ${firstChunk.content.slice(0, 300).replace(/\n/g, '\n  ')}…`);
      }
    }
    console.log();
  },
};

export const commands: ReplCommand[] = [runDailyScanCmd, showSources, showDocuments, inspectDocument];
