import '../llm-sink.js';
import { desc, eq, isNull, sql } from 'drizzle-orm';
import {
  db,
  agentRuns,
  agentSteps,
  analyses,
  companies,
  validations,
  verdicts,
} from '@sentinel/db';
import { analyzeDocument } from '../pipeline/analyze.js';
import { injectDocument } from '../pipeline/inject.js';
import type { ReplCommand } from './commands.js';

const BADGE: Record<string, string> = { passed: '✔', failed: '✖', warning: '⚠' };

const runAnalyze: ReplCommand = {
  name: 'run analyze',
  description: 'Analyze a document with the orchestrator: run analyze <docId|externalId>',
  async run(args) {
    const ref = args[0];
    if (!ref) {
      console.log('Usage: run analyze <docId|externalId>');
      return;
    }
    try {
      const result = await analyzeDocument(ref);
      console.log(`\nRun ${result.runId} completed.`);
      console.log(JSON.stringify(result.output, null, 2));
      console.log(`\nReplay it with: replay run ${result.runId.slice(0, 8)}`);
    } catch (err) {
      console.error(`\nRun FAILED: ${err instanceof Error ? err.message : err}`);
    }
  },
};

const replayRun: ReplCommand = {
  name: 'replay run',
  description: 'Replay a run tree step by step: replay run [id|last]',
  async run(args) {
    const ref = args[0] ?? 'last';
    const root =
      ref === 'last'
        ? await db.query.agentRuns.findFirst({
            where: isNull(agentRuns.parentRunId),
            orderBy: [desc(agentRuns.startedAt)],
          })
        : await db.query.agentRuns.findFirst({
            where: sql`${agentRuns.id}::text LIKE ${ref + '%'}`,
          });
    if (!root) {
      console.log(`Run not found: ${ref}`);
      return;
    }
    await printRun(root.id, 0);

    const [{ cost, calls }] = await db
      .execute<{ cost: string | null; calls: string }>(
        sql`select sum(cost_usd) as cost, count(*) as calls from llm_calls
            where run_id in (
              with recursive tree as (
                select id from agent_runs where id = ${root.id}
                union all
                select r.id from agent_runs r join tree t on r.parent_run_id = t.id
              ) select id from tree
            )`,
      )
      .then((r) => r.rows);
    console.log(`\nTotals: ${calls} LLM calls · $${Number(cost ?? 0).toFixed(4)} USD`);
  },
};

async function printRun(runId: string, depth: number): Promise<void> {
  const run = await db.query.agentRuns.findFirst({ where: eq(agentRuns.id, runId) });
  if (!run) return;
  const pad = '  '.repeat(depth);
  const statusIcon = run.status === 'completed' ? '✔' : run.status === 'failed' ? '✖' : '…';
  const conf = run.confidence != null ? ` conf=${run.confidence}` : '';
  const cost = run.totalCostUsd != null ? ` $${run.totalCostUsd.toFixed(4)}` : '';
  console.log(`\n${pad}${statusIcon} [${run.agentName}] ${run.id.slice(0, 8)}${conf}${cost} — ${run.goal.slice(0, 80)}`);
  if (run.error) console.log(`${pad}  error: ${run.error.slice(0, 200)}`);

  const steps = await db.query.agentSteps.findMany({
    where: eq(agentSteps.runId, runId),
    orderBy: (s, { asc }) => [asc(s.seq)],
  });
  const checks = await db.query.validations.findMany({ where: eq(validations.runId, runId) });
  const checksByStep = new Map<string, typeof checks>();
  for (const v of checks) {
    const key = v.stepId ?? 'run';
    checksByStep.set(key, [...(checksByStep.get(key) ?? []), v]);
  }

  const printedChildren = new Set<string>();
  for (const step of steps) {
    const dur = step.durationMs != null ? ` ${step.durationMs}ms` : '';
    let line = `${pad}  ${String(step.seq).padStart(2, '0')} ${step.type.padEnd(10)} ${step.name}${dur}`;
    const stepChecks = checksByStep.get(step.id) ?? [];
    if (stepChecks.length > 0) {
      line += `  ${stepChecks.map((v) => `${BADGE[v.status] ?? '?'}${v.validator}`).join(' ')}`;
    }
    console.log(line);
    if (step.type === 'validation') {
      const payload = step.payload as { status?: string; details?: unknown };
      console.log(`${pad}     ${BADGE[payload.status ?? ''] ?? ''} ${JSON.stringify(payload.details).slice(0, 160)}`);
    }
    if (step.type === 'spawn') {
      const payload = step.payload as { output?: { runId?: string } };
      const childRunId = payload.output?.runId;
      if (childRunId) {
        printedChildren.add(childRunId);
        await printRun(childRunId, depth + 2);
      }
    }
  }

  // Children spawned outside a spawn step (e.g. the judge, spawned by the
  // cross-model-judge validator) still belong to the tree — print them too.
  const otherChildren = await db.query.agentRuns.findMany({
    where: eq(agentRuns.parentRunId, runId),
    orderBy: (r, { asc }) => [asc(r.startedAt)],
  });
  for (const child of otherChildren) {
    if (!printedChildren.has(child.id)) await printRun(child.id, depth + 2);
  }
}

const showVerdicts: ReplCommand = {
  name: 'show verdicts',
  description: 'Latest verdict per company with citations and confidence',
  async run() {
    const rows = await db
      .select({
        company: companies.name,
        verdict: verdicts.verdict,
        action: verdicts.recommendedAction,
        deadline: verdicts.deadline,
        confidence: verdicts.confidence,
        rationale: verdicts.rationale,
        summary: analyses.summary,
        createdAt: verdicts.createdAt,
      })
      .from(verdicts)
      .innerJoin(companies, eq(companies.id, verdicts.companyId))
      .innerJoin(analyses, eq(analyses.id, verdicts.analysisId))
      .orderBy(desc(verdicts.createdAt))
      .limit(20);
    if (rows.length === 0) {
      console.log('No verdicts yet — run analyze first.');
      return;
    }
    for (const row of rows) {
      const light = row.verdict === 'aplica' ? '🔴' : row.verdict === 'no_aplica' ? '🟢' : '🟡';
      console.log(`\n${light} ${row.company} — ${row.verdict.toUpperCase()} (confianza ${row.confidence})`);
      if (row.verdict !== 'no_aplica') {
        console.log(`   Acción: ${row.action}${row.deadline ? ` antes del ${row.deadline}` : ''}`);
      }
      console.log(`   Motivo: ${row.rationale.slice(0, 160)}`);
    }
    console.log();
  },
};

const showCompanies: ReplCommand = {
  name: 'show companies',
  description: 'Active companies and their regulatory profiles',
  async run() {
    const rows = await db.query.companies.findMany();
    console.table(
      rows.map((c) => ({
        id: c.id.slice(0, 8),
        name: c.name,
        estado: c.state,
        'vol l/mes': c.monthlyVolumeLiters,
        diesel: c.hasDiesel ? 'sí' : 'no',
        'transp. propio': c.hasOwnTransport ? 'sí' : 'no',
        'permiso vence': c.permitExpiresAt ?? '—',
      })),
    );
  },
};

const injectCmd: ReplCommand = {
  name: 'inject document',
  description: 'Inject a local HTML into the pipeline: inject document <path> --titulo "..."',
  async run(args) {
    const titleIdx = args.indexOf('--titulo');
    const path = args[0];
    if (!path || titleIdx === -1 || titleIdx + 1 >= args.length) {
      console.log('Usage: inject document <ruta.html> --titulo "Título del documento"');
      return;
    }
    const titulo = args
      .slice(titleIdx + 1)
      .join(' ')
      .replace(/^["']|["']$/g, '');
    const result = await injectDocument(path, titulo);
    console.log(
      `[${result.outcome}] ${result.externalId} → documentId ${result.documentId}` +
        (result.chunkCount != null ? ` (${result.chunkCount} chunks)` : ''),
    );
    console.log(`Analyze it with: run analyze ${result.externalId}`);
  },
};

export const analyzeCommands: ReplCommand[] = [runAnalyze, replayRun, showVerdicts, showCompanies, injectCmd];
