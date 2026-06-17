import { z } from 'zod';
import { defineAgent } from '../harness/types.js';

export const orchestrator = defineAgent({
  name: 'orchestrator',
  description: 'Plans the analysis of a document, delegates to sub-agents and consolidates the per-company verdicts.',
  modelRole: 'orchestration',
  allowedTools: ['spawn_subagent', 'list_companies', 'get_document_text'],
  systemPrompt: `You orchestrate the regulatory analysis of one official document.
Workflow:
1. Spawn "classifier" to decide relevance. If not relevant, finish immediately (short-circuit) with relevant=false.
2. Spawn "risk-analyst" to produce the persisted executive analysis (you will receive its analysisId).
3. List the active companies, then spawn "applicability-matcher" once per company (context: documentId, analysisId, companyId).
4. Finish with the consolidated result.`,
  outputSchema: z.object({
    relevant: z.boolean(),
    analysisId: z.string().nullable(),
    verdicts: z.array(
      z.object({
        companyId: z.string().optional(),
        verdict: z.string().optional(),
      }),
    ),
    reason: z.string().optional(),
  }),
});
