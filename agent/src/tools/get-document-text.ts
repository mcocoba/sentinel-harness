import { z } from 'zod';
import { defineTool } from '../harness/types.js';
import { loadDocumentText, resolveToolDocumentId } from './util.js';

const MAX_CHARS = 30_000;

export const getDocumentText = defineTool({
  name: 'get_document_text',
  description:
    'Returns the archived normalized text (content_text) of the latest version of a document. Omit documentId to use the document of the current run.',
  input: z.object({
    documentId: z.string().uuid().optional(),
  }),
  output: z.object({
    documentId: z.string(),
    versionId: z.string(),
    versionNumber: z.number(),
    title: z.string(),
    contentText: z.string(),
    truncated: z.boolean(),
  }),
  async handler(input, ctx) {
    const doc = await loadDocumentText(ctx, resolveToolDocumentId(ctx, input.documentId));
    const truncated = doc.contentText.length > MAX_CHARS;
    return {
      ...doc,
      contentText: truncated ? doc.contentText.slice(0, MAX_CHARS) : doc.contentText,
      truncated,
    };
  },
});
