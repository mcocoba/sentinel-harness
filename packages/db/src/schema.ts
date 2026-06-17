import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { EMBEDDING_DIMENSIONS } from '@sentinel/core';

export const sources = pgTable('sources', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  baseUrl: text('base_url').notNull(),
  // Disabled sources are kept (and editable) but skipped by the daily scan.
  enabled: boolean('enabled').notNull().default(true),
  status: text('status').notNull().default('idle'), // idle | scanning | ok | error
  lastScanAt: timestamp('last_scan_at', { withTimezone: true }),
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// Single-row liveness signal for the background worker (pg-boss processes jobs in
// a separate OS process). The worker upserts the row 'worker' on a timer; the API
// reads lastBeatAt to tell the web whether the worker is alive without managing
// the process itself. id is a stable key, not a uuid, so the upsert target is fixed.
export const workerHeartbeat = pgTable('worker_heartbeat', {
  id: text('id').primaryKey(), // always 'worker'
  pid: integer('pid'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  lastBeatAt: timestamp('last_beat_at', { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable(
  'documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sourceId: uuid('source_id')
      .notNull()
      .references(() => sources.id),
    externalId: text('external_id').notNull(),
    url: text('url').notNull(),
    title: text('title').notNull(),
    publishedAt: date('published_at'),
    contentHash: text('content_hash').notNull(),
    storageKey: text('storage_key').notNull(),
    status: text('status').notNull().default('discovered'), // discovered | archived | embedded | failed
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('documents_source_external_idx').on(t.sourceId, t.externalId),
    index('documents_status_idx').on(t.status),
    index('documents_content_hash_idx').on(t.contentHash),
  ],
);

export const documentVersions = pgTable(
  'document_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id),
    versionNumber: integer('version_number').notNull(),
    contentHash: text('content_hash').notNull(),
    storageKey: text('storage_key').notNull(),
    // Normalized extracted text; Fase 2's citation-grounding verifies quotes against this.
    contentText: text('content_text').notNull(),
    // Heading-based section map (offset → section) for source traceability: lets
    // provenance say which section a citation came from. The HTML analog of a PDF page.
    sections: jsonb('sections').$type<Array<{ title: string; level: number; charStart: number }>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('document_versions_doc_version_idx').on(t.documentId, t.versionNumber),
    // NOT unique: a document's content can legitimately return to a hash seen in an
    // earlier version (e.g. a source page that flips back to a previous variant).
    // Each reappearance is its own version (a real change vs the current head) and
    // must re-trigger analysis — a unique (doc, hash) index would crash ingestion.
    index('document_versions_doc_hash_idx').on(t.documentId, t.contentHash),
  ],
);

export const chunks = pgTable(
  'chunks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentVersionId: uuid('document_version_id')
      .notNull()
      .references(() => documentVersions.id),
    chunkIndex: integer('chunk_index').notNull(),
    content: text('content').notNull(),
    charStart: integer('char_start').notNull(),
    charEnd: integer('char_end').notNull(),
    embedding: vector('embedding', { dimensions: EMBEDDING_DIMENSIONS }),
    embeddingModel: text('embedding_model').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('chunks_version_index_idx').on(t.documentVersionId, t.chunkIndex),
    index('chunks_embedding_idx').using('hnsw', t.embedding.op('vector_cosine_ops')),
  ],
);

// ---------- Fase 2: harness observability + domain ----------

export const companies = pgTable('companies', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  permitNumber: text('permit_number').notNull(),
  permitType: text('permit_type').notNull().default('expendio'),
  state: text('state').notNull(),
  municipality: text('municipality').notNull(),
  monthlyVolumeLiters: integer('monthly_volume_liters').notNull(),
  hasDiesel: boolean('has_diesel').notNull().default(false),
  hasOwnTransport: boolean('has_own_transport').notNull().default(false),
  permitExpiresAt: date('permit_expires_at'),
  profile: jsonb('profile'),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const agentRuns = pgTable(
  'agent_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    parentRunId: uuid('parent_run_id').references((): AnyPgColumn => agentRuns.id),
    agentName: text('agent_name').notNull(),
    goal: text('goal').notNull(),
    status: text('status').notNull().default('running'), // running | completed | failed
    documentId: uuid('document_id').references(() => documents.id),
    confidence: integer('confidence'),
    totalCostUsd: doublePrecision('total_cost_usd'),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [index('agent_runs_parent_idx').on(t.parentRunId), index('agent_runs_document_idx').on(t.documentId)],
);

export const agentSteps = pgTable(
  'agent_steps',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => agentRuns.id),
    seq: integer('seq').notNull(),
    type: text('type').notNull(), // plan | tool_call | llm_call | spawn | validation | verdict
    name: text('name').notNull(),
    payload: jsonb('payload'),
    durationMs: integer('duration_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('agent_steps_run_seq_idx').on(t.runId, t.seq)],
);

export const llmCalls = pgTable(
  'llm_calls',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id'),
    purpose: text('purpose'),
    role: text('role'),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    kind: text('kind').notNull(), // generate | embed
    messages: jsonb('messages'),
    responseText: text('response_text'),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    latencyMs: integer('latency_ms').notNull().default(0),
    costUsd: doublePrecision('cost_usd').notNull().default(0),
    ok: boolean('ok').notNull().default(true),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('llm_calls_run_idx').on(t.runId), index('llm_calls_provider_idx').on(t.provider)],
);

export const validations = pgTable(
  'validations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => agentRuns.id),
    stepId: uuid('step_id'),
    validator: text('validator').notNull(),
    status: text('status').notNull(), // passed | failed | warning
    score: integer('score'),
    details: jsonb('details'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('validations_run_idx').on(t.runId)],
);

export const analyses = pgTable(
  'analyses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id),
    documentVersionId: uuid('document_version_id')
      .notNull()
      .references(() => documentVersions.id),
    runId: uuid('run_id')
      .notNull()
      .references(() => agentRuns.id),
    summary: text('summary').notNull(),
    impact: text('impact'),
    recommendation: text('recommendation'),
    riskFiscal: integer('risk_fiscal').notNull(),
    riskOperativo: integer('risk_operativo').notNull(),
    riskLegal: integer('risk_legal').notNull(),
    urgencia: integer('urgencia').notNull(),
    confianza: integer('confianza').notNull(),
    riskLevel: text('risk_level').notNull(), // Bajo | Medio | Alto | Crítico
    citations: jsonb('citations').notNull(),
    effectiveAt: date('effective_at'),
    deadline: date('deadline'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('analyses_document_idx').on(t.documentId)],
);

export const verdicts = pgTable(
  'verdicts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    analysisId: uuid('analysis_id')
      .notNull()
      .references(() => analyses.id),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id),
    runId: uuid('run_id')
      .notNull()
      .references(() => agentRuns.id),
    verdict: text('verdict').notNull(), // aplica | no_aplica | requiere_revision
    recommendedAction: text('recommended_action').notNull(),
    deadline: date('deadline'),
    rationale: text('rationale').notNull(),
    citations: jsonb('citations').notNull(),
    confidence: integer('confidence').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('verdicts_analysis_company_idx').on(t.analysisId, t.companyId),
    index('verdicts_company_idx').on(t.companyId),
  ],
);
