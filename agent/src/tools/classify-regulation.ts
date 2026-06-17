import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { CitationSchema } from '@sentinel/core';
import { generateJson, withLlmContext } from '@sentinel/llm';
import { defineTool } from '../harness/types.js';
import { recordSchemaAttempts } from '../validators/schema-check.js';
import { loadDocumentText, resolveToolDocumentId, withGroundedCitations } from './util.js';

const ClassificationSchema = z.object({
  relevant: z.boolean(),
  category: z.string(),
  affectedActivities: z.array(z.string()),
  reason: z.string(),
  confidence: z.number().int().min(0).max(100),
  citations: z.array(CitationSchema),
});

export const classifyRegulation = defineTool({
  name: 'classify_regulation',
  description:
    'Classifies whether a regulatory document is relevant to fuel-retail (expendio de combustibles) compliance, its category and affected activities. Short-circuit signal: relevant=false.',
  input: z.object({ documentId: z.string().uuid().optional() }),
  output: ClassificationSchema,
  requiresCitations: true,
  async handler(input, ctx) {
    const doc = await loadDocumentText(ctx, resolveToolDocumentId(ctx, input.documentId));
    const system = `You are a first-line regulatory auditor triaging Mexican official documents for a fuel-retail compliance system.
### TASK: classify_regulation
Decide if the document could impose or change obligations for gasoline/diesel retail companies (estaciones de servicio / expendio de combustibles). At triage, lean inclusive: mark relevant=true when it plausibly touches their fiscal, operational or legal obligations and let later analysis weigh severity; mark relevant=false only when it clearly has nothing to do with fuel retail.
Back the decision with a verbatim citation and name the affected activities. Prose in Spanish.
Respond ONLY with a JSON object matching this schema:
${JSON.stringify(zodToJsonSchema(ClassificationSchema, { target: 'openAi' }))}`;
    const user = `## DOCUMENT TEXT\n${doc.contentText}\n## END DOCUMENT TEXT`;

    const { value, attempts } = await withLlmContext(
      { runId: ctx.runId, purpose: 'classify_regulation' },
      () =>
        generateJson(ctx.llm, {
          system,
          messages: [{ role: 'user', content: user }],
          schema: withGroundedCitations(ClassificationSchema, doc.contentText),
        }),
    );
    await recordSchemaAttempts(ctx.runId, 'classify_regulation', attempts);
    ctx.state.relevant = value.relevant;
    return value;
  },
});
