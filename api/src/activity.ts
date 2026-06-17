import { eq, sql } from 'drizzle-orm';
import { db, agentRuns, sources } from '@sentinel/db';

/** Trailing window for "recent" event counts; the map polls every ~2s. */
const WINDOW_SEC = 10;

const QUEUE_NAMES = ['daily-scan', 'ingest-document', 'analyze-document'] as const;
type QueueName = (typeof QUEUE_NAMES)[number];

interface QueueCounts {
  queued: number;
  active: number;
  failed: number;
}

export interface ActivitySnapshot {
  now: string;
  windowSec: number;
  jobs: Record<QueueName, QueueCounts>;
  sources: Array<{ code: string; status: string; lastScanAt: string | null }>;
  runningAgents: Array<{ runId: string; agentName: string; startedAt: string }>;
  recent: {
    /** Documents touched by the crawler in the window (new or re-seen). */
    docsDiscovered: number;
    chunksWritten: number;
    llmGenerate: number;
    llmEmbed: number;
    toolCalls: number;
    verdicts: number;
    lastToolName: string | null;
    lastLlmModel: string | null;
  };
  totals: { documents: number; chunks: number; verdicts: number };
}

/**
 * One cheap aggregated snapshot for the live system map. Everything the map
 * animates derives from this; it is polled every ~2s so each piece must stay
 * fast. (agent_steps/llm_calls have no created_at index — fine at this scale.)
 */
export async function getActivity(): Promise<ActivitySnapshot> {
  const [jobs, sourceRows, runningRows, [windowRow]] = await Promise.all([
    queryQueueCounts(),
    db.select({ code: sources.code, status: sources.status, lastScanAt: sources.lastScanAt }).from(sources),
    db
      .select({ id: agentRuns.id, agentName: agentRuns.agentName, startedAt: agentRuns.startedAt })
      .from(agentRuns)
      .where(eq(agentRuns.status, 'running')),
    db
      .execute<{
        docs_discovered: number;
        chunks_written: number;
        llm_generate: number;
        llm_embed: number;
        tool_calls: number;
        verdicts_recent: number;
        last_tool_name: string | null;
        last_llm_model: string | null;
        total_documents: number;
        total_chunks: number;
        total_verdicts: number;
      }>(
        sql`select
          (select count(*)::int from documents   where last_seen_at > now() - make_interval(secs => ${WINDOW_SEC})) as docs_discovered,
          (select count(*)::int from chunks      where created_at    > now() - make_interval(secs => ${WINDOW_SEC})) as chunks_written,
          (select count(*)::int from llm_calls   where kind = 'generate' and created_at > now() - make_interval(secs => ${WINDOW_SEC})) as llm_generate,
          (select count(*)::int from llm_calls   where kind = 'embed'    and created_at > now() - make_interval(secs => ${WINDOW_SEC})) as llm_embed,
          (select count(*)::int from agent_steps where type = 'tool_call' and created_at > now() - make_interval(secs => ${WINDOW_SEC})) as tool_calls,
          (select count(*)::int from verdicts    where created_at > now() - make_interval(secs => ${WINDOW_SEC})) as verdicts_recent,
          (select name  from agent_steps where type = 'tool_call' and created_at > now() - make_interval(secs => ${WINDOW_SEC}) order by created_at desc limit 1) as last_tool_name,
          (select model from llm_calls   where created_at > now() - make_interval(secs => ${WINDOW_SEC}) order by created_at desc limit 1) as last_llm_model,
          (select count(*)::int from documents) as total_documents,
          (select count(*)::int from chunks)    as total_chunks,
          (select count(*)::int from verdicts)  as total_verdicts`,
      )
      .then((r) => r.rows),
  ]);

  return {
    now: new Date().toISOString(),
    windowSec: WINDOW_SEC,
    jobs,
    sources: sourceRows.map((s) => ({
      code: s.code,
      status: s.status,
      lastScanAt: s.lastScanAt?.toISOString() ?? null,
    })),
    runningAgents: runningRows.map((r) => ({
      runId: r.id,
      agentName: r.agentName,
      startedAt: r.startedAt.toISOString(),
    })),
    recent: {
      docsDiscovered: windowRow.docs_discovered,
      chunksWritten: windowRow.chunks_written,
      llmGenerate: windowRow.llm_generate,
      llmEmbed: windowRow.llm_embed,
      toolCalls: windowRow.tool_calls,
      verdicts: windowRow.verdicts_recent,
      lastToolName: windowRow.last_tool_name,
      lastLlmModel: windowRow.last_llm_model,
    },
    totals: {
      documents: windowRow.total_documents,
      chunks: windowRow.total_chunks,
      verdicts: windowRow.total_verdicts,
    },
  };
}

async function queryQueueCounts(): Promise<Record<QueueName, QueueCounts>> {
  const empty = (): QueueCounts => ({ queued: 0, active: 0, failed: 0 });
  const jobs: Record<QueueName, QueueCounts> = {
    'daily-scan': empty(),
    'ingest-document': empty(),
    'analyze-document': empty(),
  };
  try {
    const rows = await db.execute<{ name: QueueName; state: string; n: string }>(sql`
      select name, state, count(*) as n
      from pgboss.job
      where name in ('daily-scan', 'ingest-document', 'analyze-document')
        and state in ('created', 'retry', 'active', 'failed')
      group by name, state
    `);
    for (const row of rows.rows) {
      const bucket = jobs[row.name];
      const n = Number(row.n);
      if (row.state === 'active') bucket.active += n;
      else if (row.state === 'failed') bucket.failed += n;
      else bucket.queued += n;
    }
  } catch {
    // pgboss schema does not exist until the worker has started once.
  }
  return jobs;
}
