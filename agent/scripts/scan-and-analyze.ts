import './../src/llm-sink.js';
import { eq } from 'drizzle-orm';
import { loadEnv } from '@sentinel/core';
import { db, closeDb, sources, verdicts, companies, analyses } from '@sentinel/db';
import { closeSharedBrowser } from '../src/crawlers/fetch.js';
import { runDailyScan } from '../src/pipeline/scan.js';
import { analyzeDocument } from '../src/pipeline/analyze.js';

/**
 * Scans one source at WHATEVER URL it currently points to (sources.base_url,
 * edited from /fuentes) and analyzes every document whose content changed. No
 * URLs are hardcoded — the source row is the single source of truth, mirroring
 * exactly what the worker does on a scheduled scan.
 *
 *   pnpm tsx scripts/scan-and-analyze.ts [sourceCode=demo]
 */
async function main(): Promise<void> {
  loadEnv();
  const code = process.argv[2] ?? 'demo';

  const source = await db.query.sources.findFirst({ where: eq(sources.code, code) });
  if (!source) throw new Error(`Source not found: ${code}`);
  console.log(`scanning «${code}» @ ${source.baseUrl}`);

  const summary = await runDailyScan(code); // inline ingest (no enqueue)
  const results = summary.results ?? [];
  console.log(results.map((r) => ({ ext: r.externalId, outcome: r.outcome })));

  // Only a content change on a known document triggers analysis (same rule the
  // worker applies); a first-time ingest is a baseline and stays manual.
  const changed = results.filter((r) => r.outcome === 'new_version');
  if (changed.length === 0) {
    console.log('\nSin new_version → el análisis no se dispara. Apunta la URL al contenido nuevo en /fuentes y reintenta.');
    return;
  }

  for (const doc of changed) {
    console.log(`\nanalizando ${doc.documentId} — ${doc.title}`);
    const run = await analyzeDocument(doc.documentId);
    console.log('runId:', run.runId);

    const [an] = await db.select().from(analyses).where(eq(analyses.documentId, doc.documentId)).limit(1);
    console.log({ summary: an?.summary, riskLevel: an?.riskLevel, urgencia: an?.urgencia, confianza: an?.confianza });

    const rows = await db
      .select({
        empresa: companies.name,
        estado: companies.state,
        veredicto: verdicts.verdict,
        accion: verdicts.recommendedAction,
        deadline: verdicts.deadline,
        confianza: verdicts.confidence,
      })
      .from(verdicts)
      .innerJoin(companies, eq(companies.id, verdicts.companyId))
      .where(eq(verdicts.documentId, doc.documentId));
    console.log('veredictos:');
    for (const r of rows) console.log(r);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    // The demo/live crawlers launch a shared Chromium; without closing it the
    // process never exits on its own.
    await closeSharedBrowser();
    await closeDb();
  });
