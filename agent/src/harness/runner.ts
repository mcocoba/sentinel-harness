import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, agentRuns, agentSteps, validations as validationsTable } from '@sentinel/db';
import { generateJson, llmForRole, withLlmContext, type ChatMessage } from '@sentinel/llm';
import { buildSystemPrompt } from './prompt.js';
import {
  RunFailedError,
  type AgentDef,
  type RunState,
  type SpawnResult,
  type StepType,
  type ToolCtx,
  type ToolDef,
  type ValidationEventKind,
  type ValidatorCtx,
  type ValidatorDef,
} from './types.js';

const MAX_ITERATIONS = 16;

// Discriminated on "action" so schema errors tell the model exactly what is
// wrong (live models often reply {"action": "<tool name>"} — a plain union
// reports that as an unactionable "(root): Invalid input").
const ActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('use_tool'),
    tool: z.string(),
    input: z.unknown().optional(),
    plan: z.string().optional(),
  }),
  z.object({
    action: z.literal('finish'),
    output: z.unknown(),
    plan: z.string().optional(),
  }),
]);

interface Registries {
  tools: Record<string, ToolDef>;
  agents: Record<string, AgentDef>;
  validators: ValidatorDef[];
}

// Registries are loaded lazily to break the import cycle
// (tools/index → spawn_subagent → runner → tools/index).
async function loadRegistries(): Promise<Registries> {
  const [tools, agents, validators] = await Promise.all([
    import('../tools/index.js'),
    import('../agents/index.js'),
    import('../validators/index.js'),
  ]);
  return {
    tools: tools.toolRegistry,
    agents: agents.agentRegistry,
    validators: validators.validatorRegistry,
  };
}

export interface RunResult {
  runId: string;
  output: unknown;
}

/**
 * Runs one agent to completion. Every step is persisted before the loop
 * continues; every spawn creates a child agent_run; validators fire on their
 * appliesTo events and their results land in `validations`.
 */
export async function runAgent(
  agentName: string,
  goal: string,
  context: Record<string, unknown>,
  opts: { parentRunId?: string; state?: RunState } = {},
): Promise<RunResult> {
  const { tools, agents, validators } = await loadRegistries();
  const agent = agents[agentName];
  if (!agent) throw new Error(`Unknown agent: ${agentName}`);

  const state: RunState =
    opts.state ?? ({ documentId: context.documentId as string | undefined, verdictCompanyIds: [] } as RunState);

  const [run] = await db
    .insert(agentRuns)
    .values({
      parentRunId: opts.parentRunId,
      agentName,
      goal,
      documentId: state.documentId,
    })
    .returning();
  const runId = run.id;

  let seq = 0;
  const recordStep = async (
    type: StepType,
    name: string,
    payload: unknown,
    durationMs?: number,
  ): Promise<string> => {
    const [step] = await db
      .insert(agentSteps)
      .values({ runId, seq: seq++, type, name, payload, durationMs })
      .returning();
    return step.id;
  };

  const spawn = async (
    childAgent: string,
    childGoal: string,
    childContext: Record<string, unknown>,
  ): Promise<SpawnResult> => {
    // The whole run analyzes exactly one document; live models mangle UUIDs
    // when retyping them, so the run state wins over the LLM-provided id.
    const safeContext = state.documentId
      ? { ...childContext, documentId: state.documentId }
      : childContext;
    const child = await runAgent(childAgent, childGoal, safeContext, {
      parentRunId: runId,
      state,
    });
    return { agent: childAgent, runId: child.runId, output: child.output };
  };

  const runValidators = async (
    kind: ValidationEventKind,
    name: string | undefined,
    vctx: Omit<ValidatorCtx, 'runId' | 'agentName' | 'state' | 'spawn'>,
  ): Promise<void> => {
    const applicable = validators.filter(
      (v) => v.appliesTo.kind === kind && (!v.appliesTo.name || v.appliesTo.name === name),
    );
    for (const validator of applicable) {
      let result;
      try {
        result = await validator.run({ ...vctx, runId, agentName, state, spawn });
      } catch (err) {
        if (err instanceof RunFailedError || validator.blocking) throw err;
        // A non-blocking validator crashing must not kill the run it observes.
        console.warn(`[validator] ${validator.name} errored (non-blocking):`, err);
        await db.insert(validationsTable).values({
          runId,
          stepId: vctx.stepId,
          validator: validator.name,
          status: 'warning',
          details: { error: String(err) },
        });
        continue;
      }
      if (!result) continue;
      await db.insert(validationsTable).values({
        runId,
        stepId: vctx.stepId,
        validator: validator.name,
        status: result.status,
        score: result.score,
        details: result.details,
      });
      await recordStep('validation', validator.name, {
        status: result.status,
        score: result.score,
        details: result.details,
      });
      if (result.status === 'failed' && validator.blocking) {
        throw new RunFailedError(
          `Validator ${validator.name} failed: ${JSON.stringify(result.details).slice(0, 300)}`,
          validator.name,
        );
      }
    }
  };

  const allowedTools = agent.allowedTools.map((name) => {
    const tool = tools[name];
    if (!tool) throw new Error(`Agent ${agentName} references unknown tool: ${name}`);
    return tool;
  });

  const system = buildSystemPrompt(agent, allowedTools);
  const llm = llmForRole(agent.modelRole);
  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: `## GOAL\n${goal}\n\n## CONTEXT\n${JSON.stringify(context)}\n## END CONTEXT\n\nRespond with your next action as a single JSON object.`,
    },
  ];

  try {
    for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration++) {
      const llmStarted = Date.now();
      const { value: action, attempts } = await withLlmContext({ runId, purpose: agentName }, () =>
        generateJson(llm, { system, messages, schema: ActionSchema }),
      );
      const llmStepId = await recordStep(
        'llm_call',
        `${agent.modelRole} (${llm.provider}:${llm.model})`,
        { action: action.action, attempts: attempts.length },
        Date.now() - llmStarted,
      );
      await runValidators('llm', agentName, { stepId: llmStepId, attempts });

      if (action.plan && iteration === 1) {
        await recordStep('plan', 'plan', { plan: action.plan });
      }

      if (action.action === 'finish') {
        const check = agent.outputSchema.safeParse(action.output);
        if (!check.success) {
          const issue = check.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
          await runValidators('llm', agentName, {
            attempts: [{ raw: JSON.stringify(action.output), ok: false, error: `finish output: ${issue}` }],
          });
          messages.push(
            { role: 'assistant', content: JSON.stringify(action) },
            { role: 'user', content: `Your finish output failed validation: ${issue}. Try again.` },
          );
          continue;
        }
        const output = check.data;

        await runValidators('agent', agentName, { agentOutput: output });
        if (!opts.parentRunId) {
          await runValidators('run', agentName, { agentOutput: output });
        }

        await finalizeRun(runId, 'completed', state, opts.parentRunId === undefined);
        return { runId, output };
      }

      // action.action === 'use_tool'
      const tool = tools[action.tool];
      if (!tool || !agent.allowedTools.includes(action.tool)) {
        messages.push(
          { role: 'assistant', content: JSON.stringify(action) },
          { role: 'user', content: `ERROR: tool "${action.tool}" is not available to you. Use one of: ${agent.allowedTools.join(', ')}.` },
        );
        continue;
      }

      const inputCheck = tool.input.safeParse(action.input ?? {});
      if (!inputCheck.success) {
        const issue = inputCheck.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
        await runValidators('llm', agentName, {
          attempts: [{ raw: JSON.stringify(action.input), ok: false, error: `${tool.name} input: ${issue}` }],
        });
        messages.push(
          { role: 'assistant', content: JSON.stringify(action) },
          { role: 'user', content: `ERROR: invalid input for ${tool.name}: ${issue}. Fix the input and retry.` },
        );
        continue;
      }

      const toolCtx: ToolCtx = { runId, state, llm, recordStep, spawn };
      const toolStarted = Date.now();
      let output: unknown;
      try {
        const rawOutput = await tool.handler(inputCheck.data, toolCtx);
        output = tool.output.parse(rawOutput);
      } catch (err) {
        // Blocking-validator failures are verdicts, not recoverable mishaps.
        if (err instanceof RunFailedError) throw err;
        const message = err instanceof Error ? err.message : String(err);
        await recordStep(
          'tool_call',
          tool.name,
          { input: inputCheck.data, error: message },
          Date.now() - toolStarted,
        );
        messages.push(
          { role: 'assistant', content: JSON.stringify(action) },
          { role: 'user', content: `TOOL ERROR (${tool.name}): ${message}. Adjust the input or your approach and continue.` },
        );
        continue;
      }

      const stepType: StepType = tool.name === 'spawn_subagent' ? 'spawn' : 'tool_call';
      const stepId = await recordStep(
        stepType,
        tool.name,
        { input: inputCheck.data, output },
        Date.now() - toolStarted,
      );
      await runValidators('tool', tool.name, {
        stepId,
        toolName: tool.name,
        toolOutput: output,
        requiresCitations: tool.requiresCitations,
      });

      messages.push(
        { role: 'assistant', content: JSON.stringify(action) },
        { role: 'user', content: `TOOL RESULT (${tool.name}):\n${JSON.stringify(output)}` },
      );
    }

    throw new RunFailedError(`Agent ${agentName} exceeded ${MAX_ITERATIONS} iterations without finishing`);
  } catch (err) {
    await db
      .update(agentRuns)
      .set({ status: 'failed', error: String(err), finishedAt: new Date() })
      .where(eq(agentRuns.id, runId));
    throw err;
  }
}

async function finalizeRun(
  runId: string,
  status: string,
  state: RunState,
  isRoot: boolean,
): Promise<void> {
  const [{ cost }] = await db
    .execute<{ cost: string | null }>(
      sql`select sum(cost_usd) as cost from llm_calls where run_id = ${runId}`,
    )
    .then((r) => r.rows);
  await db
    .update(agentRuns)
    .set({
      status,
      finishedAt: new Date(),
      totalCostUsd: cost ? Number(cost) : 0,
      confidence: isRoot ? (state.finalConfidence ?? null) : null,
    })
    .where(eq(agentRuns.id, runId));
}
