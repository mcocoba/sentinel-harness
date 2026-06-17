import { z } from 'zod';
import { defineTool } from '../harness/types.js';

export const spawnSubagent = defineTool({
  name: 'spawn_subagent',
  description:
    'Delegates a goal to a registered sub-agent (classifier, risk-analyst, applicability-matcher, judge). Creates a child agent_run and returns its final output.',
  input: z.object({
    agent: z.string(),
    goal: z.string(),
    context: z.record(z.unknown()).default({}),
  }),
  output: z.object({
    agent: z.string(),
    runId: z.string(),
    output: z.unknown(),
  }),
  async handler(input, ctx) {
    return ctx.spawn(input.agent, input.goal, input.context ?? {});
  },
});
