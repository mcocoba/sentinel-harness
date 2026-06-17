import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { CitationSchema } from '@sentinel/core';
import { db, analyses, companies, verdicts } from '@sentinel/db';
import { generateJson, withLlmContext } from '@sentinel/llm';
import { defineTool } from '../harness/types.js';
import { recordSchemaAttempts } from '../validators/schema-check.js';
import { loadDocumentText, withGroundedCitations } from './util.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const MatchSchema = z.object({
  verdict: z.enum(['aplica', 'no_aplica', 'requiere_revision']),
  recommendedAction: z.string(),
  // nullish: live models answer "deadline": null when there is none, and
  // optional() alone rejects null — that mismatch can loop an agent to death.
  deadline: z.string().regex(ISO_DATE).nullish(),
  rationale: z.string().min(20),
  confidence: z.number().int().min(0).max(100),
  citations: z.array(CitationSchema),
});

export const matchCompany = defineTool({
  name: 'match_company',
  description:
    'Crosses an analysis against one company regulatory profile and produces THE core verdict: aplica / no_aplica / requiere_revision with recommended action, deadline and cited basis. Persists the verdict (idempotent per analysis × company).',
  input: z.object({
    // Optional: falls back to the analysis persisted earlier in this run.
    analysisId: z.string().uuid().optional(),
    companyId: z.string().uuid(),
  }),
  output: MatchSchema.extend({ companyId: z.string(), companyName: z.string() }),
  requiresCitations: true,
  async handler(input, ctx) {
    const analysisId = input.analysisId ?? ctx.state.analysisId;
    if (!analysisId) throw new Error('No analysisId provided and the run has no persisted analysis');
    const analysis = await db.query.analyses.findFirst({ where: eq(analyses.id, analysisId) });
    if (!analysis) throw new Error(`Analysis not found: ${analysisId}`);
    const company = await db.query.companies.findFirst({ where: eq(companies.id, input.companyId) });
    if (!company) throw new Error(`Company not found: ${input.companyId}`);

    const doc = await loadDocumentText(ctx, analysis.documentId);
    const profile = {
      name: company.name,
      permitType: company.permitType,
      state: company.state,
      municipality: company.municipality,
      monthlyVolumeLiters: company.monthlyVolumeLiters,
      hasDiesel: company.hasDiesel,
      hasOwnTransport: company.hasOwnTransport,
      permitExpiresAt: company.permitExpiresAt,
    };

    const system = `You are a first-line regulatory auditor deciding whether ONE regulation applies to ONE specific fuel-retail company.
### TASK: match_company

Compare the regulation's SCOPE (who it obligates, as stated in the document) against the company profile, and pick exactly one verdict:
- "aplica": the company falls within the regulation's scope. Commit to this when the profile matches the obligated set — e.g. the rule targets a region, activity, permit type or attribute the company has. Do NOT hedge when the text and profile clearly settle it (a northern-border state such as Sonora IS within "región fronteriza norte").
- "no_aplica": an explicit element of the scope excludes this company — e.g. the rule binds only companies with an attribute this one lacks, or only a region it is not in.
- "requiere_revision": ONLY when the document is genuinely ambiguous about scope, or the profile lacks the attribute needed to decide. Name what is missing in the rationale.

The rationale (Spanish, ≥20 chars) MUST name the decisive attribute (región, tipo de permiso, diésel, transporte propio, volumen, etc.) and tie it to a verbatim citation.

Dates: "deadline" is the COMPLIANCE DEADLINE stated in the regulation text (ISO YYYY-MM-DD). If the document states no deadline, return null. NEVER use the company's permitExpiresAt — or any company attribute — as the deadline; the profile is context for applicability only, not a source of regulatory dates.

confidence (0-100): how certain the verdict is given the text and profile; reserve high values for cases the scope clearly settles.
Citations must be verbatim quotes from the document text. Prose in Spanish.
Respond ONLY with a JSON object matching this schema:
${JSON.stringify(zodToJsonSchema(MatchSchema, { target: 'openAi' }))}`;
    const user = `## CONTEXT\n${JSON.stringify({ company: profile, analysisSummary: analysis.summary })}\n## END CONTEXT\n\n## DOCUMENT TEXT\n${doc.contentText}\n## END DOCUMENT TEXT`;

    const { value, attempts } = await withLlmContext(
      { runId: ctx.runId, purpose: 'match_company' },
      () =>
        generateJson(ctx.llm, {
          system,
          messages: [{ role: 'user', content: user }],
          schema: withGroundedCitations(MatchSchema, doc.contentText),
        }),
    );
    await recordSchemaAttempts(ctx.runId, 'match_company', attempts);

    await db
      .insert(verdicts)
      .values({
        analysisId: analysis.id,
        companyId: company.id,
        documentId: analysis.documentId,
        runId: ctx.runId,
        verdict: value.verdict,
        recommendedAction: value.recommendedAction,
        deadline: value.deadline,
        rationale: value.rationale,
        citations: value.citations,
        confidence: value.confidence,
      })
      .onConflictDoUpdate({
        target: [verdicts.analysisId, verdicts.companyId],
        set: {
          runId: ctx.runId,
          verdict: value.verdict,
          recommendedAction: value.recommendedAction,
          deadline: value.deadline,
          rationale: value.rationale,
          citations: value.citations,
          confidence: value.confidence,
        },
      });

    ctx.state.verdictCompanyIds.push(company.id);
    await ctx.recordStep('verdict', company.name, {
      companyId: company.id,
      verdict: value.verdict,
      deadline: value.deadline,
      confidence: value.confidence,
    });
    return { ...value, companyId: company.id, companyName: company.name };
  },
});
