import { eq } from 'drizzle-orm';
import { db, documentVersions } from '@sentinel/db';
import { defineValidator } from '../harness/types.js';

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Every citation must exist VERBATIM (whitespace-insensitive) in the archived
 * content_text of the analyzed document version. An orphan citation FAILS the
 * whole run — this validator is blocking.
 */
export const citationGrounding = defineValidator({
  name: 'citation-grounding',
  description: 'Verifies each citation verbatim against the archived source text; an orphan quote fails the run.',
  appliesTo: { kind: 'tool' },
  blocking: true,
  async run(ctx) {
    if (!ctx.requiresCitations) return null;
    const citations = (ctx.toolOutput as { citations?: Array<{ quote: string }> })?.citations ?? [];
    if (citations.length === 0) {
      return { status: 'failed', details: { reason: 'citations[] is empty but the tool requires citations' } };
    }

    let contentText = ctx.state.contentText;
    if (!contentText && ctx.state.documentVersionId) {
      const version = await db.query.documentVersions.findFirst({
        where: eq(documentVersions.id, ctx.state.documentVersionId),
      });
      contentText = version?.contentText;
    }
    if (!contentText) {
      return { status: 'warning', details: { reason: 'no source text available to verify against' } };
    }

    const haystack = squash(contentText);
    const matches: Array<{ quote: string; foundAt: number }> = [];
    for (const citation of citations) {
      const needle = squash(citation.quote);
      const foundAt = haystack.indexOf(needle);
      if (foundAt === -1) {
        return {
          status: 'failed',
          details: {
            reason: 'citation not found verbatim in archived source text',
            orphanQuote: citation.quote,
            tool: ctx.toolName,
          },
        };
      }
      matches.push({ quote: citation.quote.slice(0, 120), foundAt });
    }
    return { status: 'passed', details: { tool: ctx.toolName, matches } };
  },
});
