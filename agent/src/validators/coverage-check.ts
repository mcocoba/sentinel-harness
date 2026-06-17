import { eq } from 'drizzle-orm';
import { db, companies, verdicts } from '@sentinel/db';
import { defineValidator } from '../harness/types.js';

/** Every active company must receive exactly one verdict in the run. */
export const coverageCheck = defineValidator({
  name: 'coverage-check',
  description: 'Every active company gets exactly one verdict for the analysis produced by the run.',
  appliesTo: { kind: 'run' },
  async run(ctx) {
    if (!ctx.state.analysisId) {
      return { status: 'passed', details: { note: 'short-circuited: no analysis, no verdicts expected' } };
    }
    const active = await db.query.companies.findMany({ where: eq(companies.active, true) });
    const rows = await db.query.verdicts.findMany({ where: eq(verdicts.analysisId, ctx.state.analysisId) });

    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.companyId, (counts.get(row.companyId) ?? 0) + 1);

    const missing = active.filter((c) => !counts.has(c.id)).map((c) => c.name);
    const duplicated = active.filter((c) => (counts.get(c.id) ?? 0) > 1).map((c) => c.name);

    if (missing.length > 0 || duplicated.length > 0) {
      return {
        status: 'failed',
        details: { missing, duplicated, expected: active.length, got: rows.length },
      };
    }
    return { status: 'passed', details: { companies: active.length, verdicts: rows.length } };
  },
});
