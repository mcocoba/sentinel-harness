import { z } from 'zod';

/** A textual citation — must exist verbatim in the archived source text. */
export const CitationSchema = z.object({
  quote: z.string().min(10),
  note: z.string().optional(),
});
export type Citation = z.infer<typeof CitationSchema>;

/** A document discovered on a source's index, not yet ingested. */
export const DiscoveredDocSchema = z.object({
  externalId: z.string().min(1),
  url: z.string().url(),
  title: z.string().min(1),
  publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type DiscoveredDoc = z.infer<typeof DiscoveredDocSchema>;

/** Payload of the ingest-document job. */
export const IngestJobPayloadSchema = z.object({
  sourceCode: z.string().min(1),
  externalId: z.string().min(1),
  url: z.string().url(),
  title: z.string().min(1),
  publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
export type IngestJobPayload = z.infer<typeof IngestJobPayloadSchema>;

export const IngestOutcomeSchema = z.enum(['created', 'new_version', 'unchanged']);
export type IngestOutcome = z.infer<typeof IngestOutcomeSchema>;

/** Shape of GET /api/pipeline/status. */
export const PipelineStatusSchema = z.object({
  sources: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      status: z.string(),
      lastScanAt: z.string().nullable(),
      lastError: z.string().nullable(),
    }),
  ),
  counters: z.object({
    documents: z.number(),
    archived: z.number(),
    embedded: z.number(),
    versions: z.number(),
    chunks: z.number(),
    embeddedChunks: z.number(),
  }),
  jobs: z.object({
    queued: z.number(),
    active: z.number(),
    failed: z.number(),
  }),
  recentDocuments: z.array(
    z.object({
      id: z.string(),
      externalId: z.string(),
      title: z.string(),
      status: z.string(),
      publishedAt: z.string().nullable(),
      firstSeenAt: z.string(),
    }),
  ),
});
export type PipelineStatus = z.infer<typeof PipelineStatusSchema>;

/** Shape of GET /api/worker/status — worker liveness + queue/job state. */
export const WorkerStatusSchema = z.object({
  worker: z.object({
    alive: z.boolean(),
    pid: z.number().nullable(),
    startedAt: z.string().nullable(),
    lastBeatAt: z.string().nullable(),
    secondsSinceBeat: z.number().nullable(),
  }),
  queues: z.array(
    z.object({
      name: z.string(),
      created: z.number(),
      active: z.number(),
      retry: z.number(),
      completed: z.number(),
      failed: z.number(),
    }),
  ),
  recentFailed: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      sourceCode: z.string().nullable(),
      externalId: z.string().nullable(),
      failedAt: z.string().nullable(),
      error: z.string().nullable(),
    }),
  ),
});
export type WorkerStatus = z.infer<typeof WorkerStatusSchema>;
