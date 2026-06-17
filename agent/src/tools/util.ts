import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db, documents, documentVersions } from '@sentinel/db';
import type { ToolCtx } from '../harness/types.js';

export interface DocText {
  documentId: string;
  versionId: string;
  versionNumber: number;
  title: string;
  contentText: string;
}

/**
 * Resolves the document a tool should operate on: the explicit input id when
 * given, otherwise the run's document. Tool inputs keep documentId optional
 * because live models mangle UUIDs when retyping them from context.
 */
export function resolveToolDocumentId(ctx: ToolCtx, inputDocumentId?: string): string {
  const documentId = inputDocumentId ?? ctx.state.documentId;
  if (!documentId) throw new Error('No documentId provided and the run has no document');
  return documentId;
}

/**
 * Wraps a citation-bearing schema so generateJson's retry loop rejects quotes
 * that are not verbatim in the source text. This lets the model self-correct
 * (live models often introduce accent/typo drift when quoting) BEFORE the
 * blocking citation-grounding validator kills the run.
 */
export function withGroundedCitations<T extends { citations: Array<{ quote: string }> }>(
  schema: z.ZodType<T>,
  contentText: string,
): z.ZodType<T> {
  const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();
  const haystack = squash(contentText);
  return schema.superRefine((value, refineCtx) => {
    value.citations.forEach((citation, i) => {
      if (!haystack.includes(squash(citation.quote))) {
        refineCtx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['citations', i, 'quote'],
          message:
            'quote is not a verbatim copy of the document text — copy the passage exactly, character by character, including accents',
        });
      }
    });
  }) as unknown as z.ZodType<T>;
}

/** Loads the latest version text of a document, caching it in the run state. */
export async function loadDocumentText(ctx: ToolCtx, documentId: string): Promise<DocText> {
  const doc = await db.query.documents.findFirst({ where: eq(documents.id, documentId) });
  if (!doc) throw new Error(`Document not found: ${documentId}`);
  const version = await db.query.documentVersions.findFirst({
    where: eq(documentVersions.documentId, documentId),
    orderBy: [desc(documentVersions.versionNumber)],
  });
  if (!version) throw new Error(`Document has no versions: ${documentId}`);

  if (ctx.state.documentId === documentId) {
    ctx.state.documentVersionId = version.id;
    ctx.state.contentText = version.contentText;
  }
  return {
    documentId,
    versionId: version.id,
    versionNumber: version.versionNumber,
    title: doc.title,
    contentText: version.contentText,
  };
}
