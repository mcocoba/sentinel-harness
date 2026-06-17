import type { ToolDef } from '../harness/types.js';
import { classifyRegulation } from './classify-regulation.js';
import { evaluateRisk } from './evaluate-risk.js';
import { getDocumentText } from './get-document-text.js';
import { listCompanies } from './list-companies.js';
import { matchCompany } from './match-company.js';
import { searchKnowledgeBase } from './search-knowledge-base.js';
import { spawnSubagent } from './spawn-subagent.js';

// Adding a tool = adding one file and one line here. The runner generates the
// agents' system prompts from this registry, so new tools appear automatically.
const tools = [
  searchKnowledgeBase,
  getDocumentText,
  classifyRegulation,
  evaluateRisk,
  matchCompany,
  listCompanies,
  spawnSubagent,
] as unknown as ToolDef[];

export const toolRegistry: Record<string, ToolDef> = Object.fromEntries(
  tools.map((t) => [t.name, t]),
);
