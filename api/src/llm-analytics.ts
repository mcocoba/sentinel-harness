import { sql } from 'drizzle-orm';
import { db } from '@sentinel/db';

export async function getLlmAnalytics() {
  const [byModel, byRole, totals, recentErrors, costPerDoc] = await Promise.all([
    db
      .execute<{
        provider: string;
        model: string;
        calls: string;
        errors: string;
        prompt_tokens: string;
        completion_tokens: string;
        cost_usd: string;
        avg_latency: string;
        p95_latency: string;
      }>(
        sql`select provider, model,
                   count(*) as calls,
                   count(*) filter (where not ok) as errors,
                   sum(prompt_tokens) as prompt_tokens,
                   sum(completion_tokens) as completion_tokens,
                   sum(cost_usd) as cost_usd,
                   avg(latency_ms) as avg_latency,
                   percentile_cont(0.95) within group (order by latency_ms) as p95_latency
            from llm_calls group by provider, model order by count(*) desc`,
      )
      .then((r) => r.rows),
    db
      .execute<{
        role: string;
        calls: string;
        errors: string;
        prompt_tokens: string;
        completion_tokens: string;
        cost_usd: string;
        avg_latency: string;
        p95_latency: string;
      }>(
        sql`select coalesce(role, 'sin rol') as role,
                   count(*) as calls,
                   count(*) filter (where not ok) as errors,
                   sum(prompt_tokens) as prompt_tokens,
                   sum(completion_tokens) as completion_tokens,
                   sum(cost_usd) as cost_usd,
                   avg(latency_ms) as avg_latency,
                   percentile_cont(0.95) within group (order by latency_ms) as p95_latency
            from llm_calls group by role order by count(*) desc`,
      )
      .then((r) => r.rows),
    db
      .execute<{ calls: string; errors: string; tokens: string; cost_usd: string }>(
        sql`select count(*) as calls,
                   count(*) filter (where not ok) as errors,
                   sum(prompt_tokens + completion_tokens) as tokens,
                   sum(cost_usd) as cost_usd
            from llm_calls`,
      )
      .then((r) => r.rows[0]),
    db
      .execute<{ provider: string; model: string; error: string; created_at: string }>(
        sql`select provider, model, left(error, 200) as error, created_at
            from llm_calls where not ok order by created_at desc limit 5`,
      )
      .then((r) => r.rows),
    db
      .execute<{ avg_cost: string | null; analyzed_docs: string }>(
        sql`select avg(total_cost_usd) as avg_cost, count(*) as analyzed_docs
            from agent_runs where parent_run_id is null and status = 'completed'`,
      )
      .then((r) => r.rows[0]),
  ]);

  const num = (v: string | null | undefined) => (v == null ? 0 : Number(v));
  const mapRow = (r: Record<string, string>) => ({
    calls: num(r.calls),
    errors: num(r.errors),
    promptTokens: num(r.prompt_tokens),
    completionTokens: num(r.completion_tokens),
    costUsd: num(r.cost_usd),
    avgLatencyMs: Math.round(num(r.avg_latency)),
    p95LatencyMs: Math.round(num(r.p95_latency)),
  });

  return {
    byModel: byModel.map((r) => ({ provider: r.provider, model: r.model, ...mapRow(r) })),
    byRole: byRole.map((r) => ({ role: r.role, ...mapRow(r) })),
    totals: {
      calls: num(totals.calls),
      errors: num(totals.errors),
      tokens: num(totals.tokens),
      costUsd: num(totals.cost_usd),
      errorRate: num(totals.calls) > 0 ? num(totals.errors) / num(totals.calls) : 0,
    },
    costPerAnalyzedDoc: num(costPerDoc.avg_cost),
    analyzedDocs: num(costPerDoc.analyzed_docs),
    recentErrors,
  };
}
