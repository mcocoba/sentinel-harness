import type { AgentDef } from '../harness/types.js';
import { applicabilityMatcher } from './applicability-matcher.js';
import { classifier } from './classifier.js';
import { judge } from './judge.js';
import { orchestrator } from './orchestrator.js';
import { riskAnalyst } from './risk-analyst.js';

// Adding a sub-agent = adding one file and one line here.
const agents = [orchestrator, classifier, riskAnalyst, applicabilityMatcher, judge];

export const agentRegistry: Record<string, AgentDef> = Object.fromEntries(
  agents.map((a) => [a.name, a]),
);
