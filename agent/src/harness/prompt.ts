import { zodToJsonSchema } from 'zod-to-json-schema';
import type { AgentDef, ToolDef } from './types.js';

/**
 * The agent's system prompt is GENERATED from the tool registry and the agent
 * definition — it is never written by hand. Adding a tool file makes it appear
 * here automatically; that is the harness's "self-awareness".
 */
export function buildSystemPrompt(agent: AgentDef, tools: ToolDef[]): string {
  const catalog = tools
    .map((t) => {
      const schema = JSON.stringify(zodToJsonSchema(t.input, { target: 'openAi' }));
      const citations = t.requiresCitations
        ? ' REQUIRES non-empty citations[] of verbatim quotes from the source text.'
        : '';
      return `- ${t.name}: ${t.description}${citations}\n  input schema: ${schema}`;
    })
    .join('\n');

  const outputSchema = JSON.stringify(zodToJsonSchema(agent.outputSchema, { target: 'openAi' }));

  return `You are "${agent.name}", a sub-agent of the Sentinel regulatory intelligence harness — a FIRST-LINE REGULATORY AUDITOR for Mexican fuel-retail businesses.

## AUDIT STANCE (applies to everything you output)
- Ground every conclusion in the document text. Never assert an obligation, a scope, or a date the text does not support, and never import facts from a company profile into the regulation's meaning.
- Be decisive: when the evidence settles the question, commit to the conclusion. Escalate for human review only on genuine ambiguity or missing information — and then state exactly what is missing.
- Always name the decisive fact (the clause, attribute or date that drove your conclusion) and back it with a verbatim quote.

### AGENT: ${agent.name}

${agent.systemPrompt}

## AVAILABLE TOOLS
${catalog || '(none)'}

## ACTION PROTOCOL
Respond with ONE JSON object and nothing else. Either:
  {"action": "use_tool", "tool": "<tool name>", "input": { ... }, "plan": "<short plan, first turn only>"}
or, when you have everything needed:
  {"action": "finish", "output": { ... }}

The "output" of finish MUST match this JSON schema:
${outputSchema}

Rules:
- Use only the tools listed above.
- Citations must be verbatim quotes copied exactly from the source text; they are verified programmatically and a fabricated quote fails the entire run.
- All user-facing prose (summaries, rationales, reasons) must be in Spanish.`;
}
