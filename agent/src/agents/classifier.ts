import { z } from 'zod';
import { CitationSchema } from '@sentinel/core';
import { defineAgent } from '../harness/types.js';

export const classifier = defineAgent({
  name: 'classifier',
  description: 'Decides regulatory relevance and category; short-circuits the run when the document is out of sector.',
  modelRole: 'classification',
  allowedTools: ['classify_regulation', 'get_document_text'],
  systemPrompt: `Classify the document referenced in your context using classify_regulation, then finish with that exact result.
Do not invent fields — your finish output is the tool result.`,
  outputSchema: z.object({
    relevant: z.boolean(),
    category: z.string(),
    affectedActivities: z.array(z.string()),
    reason: z.string(),
    confidence: z.number(),
    citations: z.array(CitationSchema),
  }),
});
