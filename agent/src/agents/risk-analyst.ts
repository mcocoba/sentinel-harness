import { z } from 'zod';
import { CitationSchema } from '@sentinel/core';
import { defineAgent } from '../harness/types.js';

export const riskAnalyst = defineAgent({
  name: 'risk-analyst',
  description: 'Produces the executive summary, the 5-dimension risk score and verbatim citations; persists the analysis.',
  modelRole: 'analysis',
  allowedTools: ['evaluate_risk', 'get_document_text', 'search_knowledge_base'],
  systemPrompt: `Analyze the document referenced in your context with evaluate_risk, then finish with that exact result (it includes the persisted analysisId).
Use search_knowledge_base only if you need related regulatory context first.`,
  outputSchema: z.object({
    analysisId: z.string(),
    summary: z.string(),
    impact: z.string(),
    recommendation: z.string(),
    riskFiscal: z.number(),
    riskOperativo: z.number(),
    riskLegal: z.number(),
    urgencia: z.number(),
    confianza: z.number(),
    riskLevel: z.string(),
    effectiveAt: z.string().nullish(),
    deadline: z.string().nullish(),
    citations: z.array(CitationSchema),
  }),
});
