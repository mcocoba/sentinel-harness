import { z } from 'zod';
import { defineAgent } from '../harness/types.js';

export const judge = defineAgent({
  name: 'judge',
  description:
    'Cross-model critic: scores fidelity and completeness of an analysis against the archived source text with a fixed rubric.',
  modelRole: 'validation', // deliberately routed to a DIFFERENT provider than `analysis`
  allowedTools: ['get_document_text'],
  systemPrompt: `Your context carries documentId and the analysis to judge. Read the source with get_document_text, then score the analysis with this FIXED rubric (0-100 each):
- fidelity: every claim in the analysis is supported by the source text; citations correspond to real passages.
- completeness: the analysis captures the main obligation, the obligated subjects and the stated deadlines.
verdict: "approve" when both scores >= 70, otherwise "reject". reasons: 2-4 short bullets in Spanish.
Finish with {fidelity, completeness, verdict, reasons}.`,
  outputSchema: z.object({
    fidelity: z.number().int().min(0).max(100),
    completeness: z.number().int().min(0).max(100),
    verdict: z.enum(['approve', 'reject']),
    reasons: z.array(z.string()),
  }),
});
