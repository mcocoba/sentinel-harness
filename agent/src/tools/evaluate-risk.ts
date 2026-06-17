import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { CitationSchema } from '@sentinel/core';
import { db, analyses } from '@sentinel/db';
import { generateJson, withLlmContext } from '@sentinel/llm';
import { defineTool } from '../harness/types.js';
import { recordSchemaAttempts } from '../validators/schema-check.js';
import { loadDocumentText, resolveToolDocumentId, withGroundedCitations } from './util.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const RiskSchema = z.object({
  summary: z.string().min(20),
  impact: z.string(),
  recommendation: z.string(),
  riskFiscal: z.number().int().min(0).max(100),
  riskOperativo: z.number().int().min(0).max(100),
  riskLegal: z.number().int().min(0).max(100),
  urgencia: z.number().int().min(0).max(100),
  confianza: z.number().int().min(0).max(100),
  riskLevel: z.enum(['Bajo', 'Medio', 'Alto', 'Crítico']),
  // nullish: live models answer null for absent dates; optional() rejects null.
  effectiveAt: z.string().regex(ISO_DATE).nullish(),
  deadline: z.string().regex(ISO_DATE).nullish(),
  citations: z.array(CitationSchema),
});

export const evaluateRisk = defineTool({
  name: 'evaluate_risk',
  description:
    'Produces the executive analysis of a relevant document: summary, 5-dimension risk (fiscal, operativo, legal, urgencia, confianza), level, deadline/effective dates and textual citations. Persists the analysis.',
  input: z.object({ documentId: z.string().uuid().optional() }),
  output: RiskSchema.extend({ analysisId: z.string() }),
  requiresCitations: true,
  async handler(input, ctx) {
    const doc = await loadDocumentText(ctx, resolveToolDocumentId(ctx, input.documentId));
    const system = `You are a first-line regulatory risk auditor for Mexican fuel-retail companies.
### TASK: evaluate_risk
Produce an executive analysis a compliance officer can act on:
- summary: what changed and who it obligates.
- impact: the concrete operational/fiscal consequence for a fuel retailer.
- recommendation: the first action to take.
Score 0-100 each: riskFiscal, riskOperativo, riskLegal, urgencia, plus your confianza in the analysis. Calibrate — reserve high scores for clear, material, time-bound obligations; do not default to the middle.
riskLevel: Bajo | Medio | Alto | Crítico.
Dates (ISO YYYY-MM-DD): set effectiveAt / deadline ONLY when the document text states them; otherwise null. Do not infer or invent dates.
Citations must be verbatim quotes from the document text. Prose in Spanish.
Respond ONLY with a JSON object matching this schema:
${JSON.stringify(zodToJsonSchema(RiskSchema, { target: 'openAi' }))}`;
    const user = `## DOCUMENT TEXT\n${doc.contentText}\n## END DOCUMENT TEXT`;

    const { value, attempts } = await withLlmContext(
      { runId: ctx.runId, purpose: 'evaluate_risk' },
      () =>
        generateJson(ctx.llm, {
          system,
          messages: [{ role: 'user', content: user }],
          schema: withGroundedCitations(RiskSchema, doc.contentText),
        }),
    );
    await recordSchemaAttempts(ctx.runId, 'evaluate_risk', attempts);

    const [analysis] = await db
      .insert(analyses)
      .values({
        documentId: doc.documentId,
        documentVersionId: doc.versionId,
        runId: ctx.runId,
        summary: value.summary,
        impact: value.impact,
        recommendation: value.recommendation,
        riskFiscal: value.riskFiscal,
        riskOperativo: value.riskOperativo,
        riskLegal: value.riskLegal,
        urgencia: value.urgencia,
        confianza: value.confianza,
        riskLevel: value.riskLevel,
        citations: value.citations,
        effectiveAt: value.effectiveAt,
        deadline: value.deadline,
      })
      .returning();

    ctx.state.analysisId = analysis.id;
    ctx.state.confianza = value.confianza;
    return { ...value, analysisId: analysis.id };
  },
});
