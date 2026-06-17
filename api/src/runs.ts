import { desc, eq, isNull, sql } from 'drizzle-orm';
import {
  db,
  agentRuns,
  agentSteps,
  analyses,
  documents,
  documentVersions,
  llmCalls,
  validations,
} from '@sentinel/db';

const MESSAGE_CAP = 4000;
const SOURCE_CAP = 40_000;

export async function listRuns(limit = 25) {
  const roots = await db
    .select({
      id: agentRuns.id,
      agentName: agentRuns.agentName,
      goal: agentRuns.goal,
      status: agentRuns.status,
      confidence: agentRuns.confidence,
      totalCostUsd: agentRuns.totalCostUsd,
      error: agentRuns.error,
      startedAt: agentRuns.startedAt,
      finishedAt: agentRuns.finishedAt,
      documentId: agentRuns.documentId,
      documentTitle: documents.title,
    })
    .from(agentRuns)
    .leftJoin(documents, eq(documents.id, agentRuns.documentId))
    .where(isNull(agentRuns.parentRunId))
    .orderBy(desc(agentRuns.startedAt))
    .limit(limit);

  return Promise.all(
    roots.map(async (run) => {
      const checks = await collectTreeValidations(run.id);
      return {
        ...run,
        startedAt: run.startedAt.toISOString(),
        finishedAt: run.finishedAt?.toISOString() ?? null,
        validations: summarizeChecks(checks),
      };
    }),
  );
}

export async function getRunTree(runId: string) {
  const run = await db.query.agentRuns.findFirst({ where: eq(agentRuns.id, runId) });
  if (!run) return null;

  let document = null;
  let sourceText: string | null = null;
  if (run.documentId) {
    const doc = await db.query.documents.findFirst({ where: eq(documents.id, run.documentId) });
    if (doc) {
      document = { id: doc.id, title: doc.title, externalId: doc.externalId, url: doc.url };
      const version = await db.query.documentVersions.findMany({
        where: eq(documentVersions.documentId, doc.id),
        orderBy: (v, { desc: d }) => [d(v.versionNumber)],
        limit: 1,
      });
      sourceText = version[0]?.contentText.slice(0, SOURCE_CAP) ?? null;
    }
  }

  return { run: await buildRunNode(run.id), document, sourceText };
}

async function buildRunNode(runId: string): Promise<unknown> {
  const run = await db.query.agentRuns.findFirst({ where: eq(agentRuns.id, runId) });
  if (!run) return null;

  const [steps, checks, calls, children] = await Promise.all([
    db.query.agentSteps.findMany({
      where: eq(agentSteps.runId, runId),
      orderBy: (s, { asc }) => [asc(s.seq)],
    }),
    db.query.validations.findMany({
      where: eq(validations.runId, runId),
      orderBy: (v, { asc }) => [asc(v.createdAt)],
    }),
    db.query.llmCalls.findMany({
      where: eq(llmCalls.runId, runId),
      orderBy: (c, { asc }) => [asc(c.createdAt)],
    }),
    db.query.agentRuns.findMany({
      where: eq(agentRuns.parentRunId, runId),
      orderBy: (r, { asc }) => [asc(r.startedAt)],
    }),
  ]);

  return {
    id: run.id,
    agentName: run.agentName,
    goal: run.goal,
    status: run.status,
    confidence: run.confidence,
    totalCostUsd: run.totalCostUsd,
    error: run.error,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    steps: steps.map((s) => ({
      id: s.id,
      seq: s.seq,
      type: s.type,
      name: s.name,
      payload: s.payload,
      durationMs: s.durationMs,
      validations: checks
        .filter((v) => v.stepId === s.id)
        .map((v) => ({ validator: v.validator, status: v.status, score: v.score, details: v.details })),
    })),
    validations: checks.map((v) => ({
      validator: v.validator,
      status: v.status,
      score: v.score,
      details: v.details,
      stepId: v.stepId,
    })),
    llmCalls: calls.map((c) => ({
      id: c.id,
      purpose: c.purpose,
      role: c.role,
      provider: c.provider,
      model: c.model,
      kind: c.kind,
      promptTokens: c.promptTokens,
      completionTokens: c.completionTokens,
      latencyMs: c.latencyMs,
      costUsd: c.costUsd,
      ok: c.ok,
      error: c.error,
      messages: capMessages(c.messages),
      responseText: c.responseText?.slice(0, MESSAGE_CAP) ?? null,
    })),
    children: await Promise.all(children.map((child) => buildRunNode(child.id))),
  };
}

function capMessages(messages: unknown): unknown {
  if (!messages || typeof messages !== 'object') return messages;
  const m = messages as { system?: string; messages?: Array<{ role: string; content: string }> };
  return {
    system: m.system?.slice(0, MESSAGE_CAP),
    messages: m.messages?.map((msg) => ({
      role: msg.role,
      content: msg.content.length > MESSAGE_CAP ? `${msg.content.slice(0, MESSAGE_CAP)}… [truncado]` : msg.content,
    })),
  };
}

async function collectTreeValidations(rootId: string) {
  const result: Array<{ status: string }> = [];
  const queue = [rootId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    const checks = await db.query.validations.findMany({ where: eq(validations.runId, id) });
    result.push(...checks);
    const children = await db.query.agentRuns.findMany({ where: eq(agentRuns.parentRunId, id) });
    queue.push(...children.map((c) => c.id));
  }
  return result;
}

function summarizeChecks(checks: Array<{ status: string }>) {
  return {
    passed: checks.filter((c) => c.status === 'passed').length,
    failed: checks.filter((c) => c.status === 'failed').length,
    warning: checks.filter((c) => c.status === 'warning').length,
  };
}

export async function listVerdicts() {
  const rows = await db.execute<{
    id: string;
    verdict: string;
    recommended_action: string;
    deadline: string | null;
    rationale: string;
    confidence: number;
    citations: unknown;
    created_at: string;
    run_id: string;
    analysis_id: string;
    company_name: string;
    company_municipality: string;
    company_state: string;
    document_title: string;
    document_id: string;
    document_url: string;
    document_published_at: string | null;
    source_name: string;
    summary: string;
    risk_level: string;
    urgencia: number;
  }>(
    // One row per (company × document): the latest verdict for each company on
    // each detected regulation. A company affected by N regulations yields N
    // rows; the UI groups them by document. Newest detections first.
    sql`
      select * from (
        select distinct on (v.company_id, v.document_id)
          v.id, v.verdict, v.recommended_action, v.deadline, v.rationale, v.confidence,
          v.citations, v.created_at, v.run_id, v.analysis_id,
          c.name as company_name, c.municipality as company_municipality, c.state as company_state,
          d.title as document_title, d.id as document_id, d.url as document_url, d.published_at as document_published_at,
          s.name as source_name,
          a.summary, a.risk_level, a.urgencia
        from verdicts v
        join companies c on c.id = v.company_id
        join documents d on d.id = v.document_id
        join sources s on s.id = d.source_id
        join analyses a on a.id = v.analysis_id
        order by v.company_id, v.document_id, v.created_at desc
      ) t
      order by t.created_at desc
    `,
  );
  return rows.rows;
}
