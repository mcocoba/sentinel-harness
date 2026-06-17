import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import PgBoss from 'pg-boss';
import { QUEUES, loadEnv } from '@sentinel/core';
import { getActivity } from './activity.js';
import { ApiError, createCompany, deleteCompany, listCompanies, updateCompany } from './companies.js';
import { getLlmAnalytics } from './llm-analytics.js';
import { getVerdictProvenance, NotFoundError } from './provenance.js';
import { getRunTree, listRuns, listVerdicts } from './runs.js';
import { createSource, deleteSource, listSources, sourceCatalog, updateSource } from './sources.js';
import { getPipelineStatus } from './status.js';
import { cancelJob, getWorkerStatus, JobNotFoundError, retryJob } from './worker.js';

loadEnv();

const app = new Hono();
app.use('*', cors({ origin: ['http://localhost:3000'] }));

app.get('/health', (c) => c.json({ ok: true }));

app.get('/api/pipeline/status', async (c) => {
  try {
    return c.json(await getPipelineStatus());
  } catch (err) {
    console.error('[api] status failed:', err);
    return c.json({ error: 'Database unavailable' }, 503);
  }
});

app.get('/api/activity', async (c) => {
  try {
    return c.json(await getActivity());
  } catch (err) {
    console.error('[api] activity failed:', err);
    return c.json({ error: 'Database unavailable' }, 503);
  }
});

// Send-only pg-boss instance, started lazily on first scan request.
let boss: PgBoss | undefined;
async function getBoss(): Promise<PgBoss> {
  if (!boss) {
    boss = new PgBoss(process.env.DATABASE_URL!);
    await boss.start();
    await boss.createQueue(QUEUES.DAILY_SCAN);
  }
  return boss;
}

app.post('/api/pipeline/scan', async (c) => {
  try {
    const jobId = await (await getBoss()).send(QUEUES.DAILY_SCAN, {});
    return c.json({ queued: true, jobId }, 202);
  } catch (err) {
    console.error('[api] scan enqueue failed:', err);
    return c.json({ error: 'Could not enqueue scan — is the database up?' }, 503);
  }
});

app.post('/api/analyze/:docId', async (c) => {
  try {
    const boss = await getBoss();
    await boss.createQueue(QUEUES.ANALYZE_DOCUMENT);
    const jobId = await boss.send(QUEUES.ANALYZE_DOCUMENT, { documentId: c.req.param('docId') });
    return c.json({ queued: true, jobId }, 202);
  } catch (err) {
    console.error('[api] analyze enqueue failed:', err);
    return c.json({ error: 'Could not enqueue analysis' }, 503);
  }
});

// ---------- worker health + queue control ----------

app.get('/api/worker/status', async (c) => {
  try {
    return c.json(await getWorkerStatus());
  } catch (err) {
    console.error('[api] worker status failed:', err);
    return c.json({ error: 'Database unavailable' }, 503);
  }
});

app.post('/api/worker/jobs/:id/retry', async (c) => {
  try {
    const jobId = await retryJob(await getBoss(), c.req.param('id'));
    return c.json({ requeued: true, jobId }, 202);
  } catch (err) {
    if (err instanceof JobNotFoundError) return c.json({ error: err.message }, 404);
    console.error('[api] job retry failed:', err);
    return c.json({ error: 'Could not requeue job' }, 503);
  }
});

app.post('/api/worker/jobs/:id/cancel', async (c) => {
  try {
    await cancelJob(await getBoss(), c.req.param('id'));
    return c.json({ cancelled: true });
  } catch (err) {
    if (err instanceof JobNotFoundError) return c.json({ error: err.message }, 404);
    console.error('[api] job cancel failed:', err);
    return c.json({ error: 'Could not cancel job' }, 503);
  }
});

app.get('/api/runs', async (c) => {
  try {
    const limit = Number(c.req.query('limit') ?? 25);
    return c.json({ runs: await listRuns(limit) });
  } catch (err) {
    console.error('[api] runs failed:', err);
    return c.json({ error: 'Database unavailable' }, 503);
  }
});

app.get('/api/runs/:id', async (c) => {
  try {
    const tree = await getRunTree(c.req.param('id'));
    if (!tree) return c.json({ error: 'Run not found' }, 404);
    return c.json(tree);
  } catch (err) {
    console.error('[api] run detail failed:', err);
    return c.json({ error: 'Database unavailable' }, 503);
  }
});

app.get('/api/llm/analytics', async (c) => {
  try {
    return c.json(await getLlmAnalytics());
  } catch (err) {
    console.error('[api] analytics failed:', err);
    return c.json({ error: 'Database unavailable' }, 503);
  }
});

app.get('/api/verdicts', async (c) => {
  try {
    return c.json({ verdicts: await listVerdicts() });
  } catch (err) {
    console.error('[api] verdicts failed:', err);
    return c.json({ error: 'Database unavailable' }, 503);
  }
});

app.get('/api/verdicts/:id/provenance', async (c) => {
  try {
    return c.json(await getVerdictProvenance(c.req.param('id')));
  } catch (err) {
    if (err instanceof NotFoundError) return c.json({ error: err.message }, 404);
    console.error('[api] verdict provenance failed:', err);
    return c.json({ error: 'Database unavailable' }, 503);
  }
});

// ---------- companies CRUD ----------

/** Map a Postgres driver error to a friendly status + message. */
function dbErrorStatus(err: unknown): { status: 409 | 503; message: string } {
  const code =
    (err as { code?: string })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
  if (code === '23505') return { status: 409, message: 'Ya existe una empresa con ese nombre' };
  if (code === '23503')
    return { status: 409, message: 'La empresa tiene veredictos asociados; desactívala en vez de borrarla' };
  return { status: 503, message: 'Database unavailable' };
}

app.get('/api/companies', async (c) => {
  try {
    return c.json({ companies: await listCompanies() });
  } catch (err) {
    console.error('[api] companies list failed:', err);
    return c.json({ error: 'Database unavailable' }, 503);
  }
});

app.post('/api/companies', async (c) => {
  try {
    const body = (await c.req.json()) as Record<string, unknown>;
    return c.json({ company: await createCompany(body) }, 201);
  } catch (err) {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    const { status, message } = dbErrorStatus(err);
    console.error('[api] company create failed:', err);
    return c.json({ error: message }, status);
  }
});

app.put('/api/companies/:id', async (c) => {
  try {
    const body = (await c.req.json()) as Record<string, unknown>;
    return c.json({ company: await updateCompany(c.req.param('id'), body) });
  } catch (err) {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    const { status, message } = dbErrorStatus(err);
    console.error('[api] company update failed:', err);
    return c.json({ error: message }, status);
  }
});

app.delete('/api/companies/:id', async (c) => {
  try {
    await deleteCompany(c.req.param('id'));
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    const { status, message } = dbErrorStatus(err);
    console.error('[api] company delete failed:', err);
    return c.json({ error: message }, status);
  }
});

// ---------- sources CRUD ----------

/** Map a Postgres driver error to a friendly status + message for sources. */
function sourceDbErrorStatus(err: unknown): { status: 409 | 503; message: string } {
  const code =
    (err as { code?: string })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
  if (code === '23505') return { status: 409, message: 'Ya existe una fuente con ese código' };
  if (code === '23503')
    return { status: 409, message: 'La fuente tiene documentos asociados; deshabilítala en vez de borrarla' };
  return { status: 503, message: 'Database unavailable' };
}

app.get('/api/sources', async (c) => {
  try {
    return c.json({ sources: await listSources(), catalog: await sourceCatalog() });
  } catch (err) {
    console.error('[api] sources list failed:', err);
    return c.json({ error: 'Database unavailable' }, 503);
  }
});

app.post('/api/sources', async (c) => {
  try {
    const body = (await c.req.json()) as Record<string, unknown>;
    return c.json({ source: await createSource(body) }, 201);
  } catch (err) {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    const { status, message } = sourceDbErrorStatus(err);
    console.error('[api] source create failed:', err);
    return c.json({ error: message }, status);
  }
});

app.put('/api/sources/:code', async (c) => {
  try {
    const body = (await c.req.json()) as Record<string, unknown>;
    return c.json({ source: await updateSource(c.req.param('code'), body) });
  } catch (err) {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    const { status, message } = sourceDbErrorStatus(err);
    console.error('[api] source update failed:', err);
    return c.json({ error: message }, status);
  }
});

app.delete('/api/sources/:code', async (c) => {
  try {
    await deleteSource(c.req.param('code'));
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
    const { status, message } = sourceDbErrorStatus(err);
    console.error('[api] source delete failed:', err);
    return c.json({ error: message }, status);
  }
});

app.post('/api/sources/:code/scan', async (c) => {
  try {
    const jobId = await (await getBoss()).send(QUEUES.DAILY_SCAN, { sourceCode: c.req.param('code') });
    return c.json({ queued: true, jobId }, 202);
  } catch (err) {
    console.error('[api] source scan enqueue failed:', err);
    return c.json({ error: 'Could not enqueue scan — is the database up?' }, 503);
  }
});

const port = Number(process.env.API_PORT ?? 4001);
serve({ fetch: app.fetch, port }, () => {
  console.log(`[api] listening on http://localhost:${port}`);
});
