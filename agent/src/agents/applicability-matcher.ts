import { z } from 'zod';
import { CitationSchema } from '@sentinel/core';
import { defineAgent } from '../harness/types.js';

export const applicabilityMatcher = defineAgent({
  name: 'applicability-matcher',
  description: 'Crosses the analysis against one company profile and emits the per-company verdict.',
  modelRole: 'analysis',
  allowedTools: ['match_company', 'list_companies'],
  systemPrompt: `Your context carries analysisId and companyId. Call match_company with them, then finish with that exact result.
You MUST call match_company before finishing — it persists the verdict. A finish output that was not produced by a successful match_company call is invalid, even if it matches the schema. If match_company errors, fix the input and call it again; never invent a verdict yourself.`,
  outputSchema: z.object({
    companyId: z.string(),
    companyName: z.string(),
    verdict: z.enum(['aplica', 'no_aplica', 'requiere_revision']),
    recommendedAction: z.string(),
    deadline: z.string().nullish(),
    rationale: z.string(),
    confidence: z.number(),
    citations: z.array(CitationSchema),
  }),
});
