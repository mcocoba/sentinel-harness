import '../llm-sink.js';
import { desc, eq, or, sql } from 'drizzle-orm';
import { db, documents, documentVersions } from '@sentinel/db';
import { crossProviderStatus } from '@sentinel/llm';
import { runAgent, type RunResult } from '../harness/runner.js';
import type { RunState } from '../harness/types.js';

/** Resolves a document by uuid, uuid prefix or externalId. */
export async function resolveDocument(ref: string) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}/.test(ref);
  const doc = await db.query.documents.findFirst({
    where: isUuid
      ? eq(documents.id, ref)
      : or(eq(documents.externalId, ref), sql`${documents.id}::text LIKE ${ref + '%'}`),
  });
  if (!doc) throw new Error(`Document not found: ${ref}`);
  return doc;
}

/**
 * Entry point of the harness: runs the orchestrator over one document.
 * The orchestrator spawns its own sub-agents; everything lands in the four
 * observability tables.
 */
export async function analyzeDocument(documentRef: string): Promise<RunResult> {
  const doc = await resolveDocument(documentRef);
  const version = await db.query.documentVersions.findFirst({
    where: eq(documentVersions.documentId, doc.id),
    orderBy: [desc(documentVersions.versionNumber)],
  });
  if (!version) throw new Error(`Document has no versions: ${doc.id}`);

  const cross = crossProviderStatus();
  console.log(
    `[analyze] analysis=${cross.analysis} validation=${cross.validation}` +
      (cross.ok ? ' (cross-provider ✓)' : ' — WARNING: judge shares provider with analysis'),
  );

  const state: RunState = {
    documentId: doc.id,
    documentVersionId: version.id,
    contentText: version.contentText,
    verdictCompanyIds: [],
  };

  return runAgent(
    'orchestrator',
    `Analyze the official document "${doc.title}" and produce a compliance verdict for every active company.`,
    { documentId: doc.id },
    { state },
  );
}
