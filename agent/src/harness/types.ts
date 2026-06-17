import type { z } from 'zod';
import type { JsonAttempt, LlmClient, ModelRole } from '@sentinel/llm';

/** Mutable state shared across one run tree (owned by the root run). */
export interface RunState {
  documentId?: string;
  documentVersionId?: string;
  /** Normalized source text — citations are verified verbatim against this. */
  contentText?: string;
  relevant?: boolean;
  analysisId?: string;
  /** Risk confidence reported by the analysis. */
  confianza?: number;
  /** Score from the cross-model judge. */
  judgeScore?: number;
  /** min(confianza, judgeScore) — set by confidence-threshold. */
  finalConfidence?: number;
  verdictCompanyIds: string[];
}

export interface SpawnResult {
  agent: string;
  runId: string;
  output: unknown;
}

/** What tool handlers receive. */
export interface ToolCtx {
  runId: string;
  state: RunState;
  /** Chat client bound to the calling agent's model role, fully instrumented. */
  llm: LlmClient;
  recordStep(type: StepType, name: string, payload: unknown, durationMs?: number): Promise<string>;
  spawn(agentName: string, goal: string, context: Record<string, unknown>): Promise<SpawnResult>;
}

export type StepType = 'plan' | 'tool_call' | 'llm_call' | 'spawn' | 'validation' | 'verdict';

export interface ToolDef<I = unknown, O = unknown> {
  name: string;
  /** Injected into the agents' system prompt — the agent knows its tools from code. */
  description: string;
  input: z.ZodType<I>;
  output: z.ZodType<O>;
  /** When true the runner demands non-empty citations[] and runs citation-grounding. */
  requiresCitations?: boolean;
  handler(input: I, ctx: ToolCtx): Promise<O>;
}

export function defineTool<I, O>(def: ToolDef<I, O>): ToolDef<I, O> {
  return def;
}

export interface AgentDef {
  name: string;
  description: string;
  systemPrompt: string;
  allowedTools: string[];
  modelRole: ModelRole;
  outputSchema: z.ZodType<unknown>;
}

export function defineAgent(def: AgentDef): AgentDef {
  return def;
}

export type ValidationEventKind = 'llm' | 'tool' | 'agent' | 'run';

export interface ValidatorCtx {
  runId: string;
  stepId?: string;
  agentName: string;
  state: RunState;
  /** kind 'llm': parse attempts from generateJson. */
  attempts?: JsonAttempt[];
  /** kind 'tool'. */
  toolName?: string;
  toolOutput?: unknown;
  requiresCitations?: boolean;
  /** kind 'agent'. */
  agentOutput?: unknown;
  spawn(agentName: string, goal: string, context: Record<string, unknown>): Promise<SpawnResult>;
}

export interface ValidatorResult {
  status: 'passed' | 'failed' | 'warning';
  score?: number;
  details?: unknown;
}

export interface ValidatorDef {
  name: string;
  description: string;
  appliesTo: { kind: ValidationEventKind; name?: string };
  /** A failed blocking validator aborts the whole run. */
  blocking?: boolean;
  /** Return null when not applicable to this event (nothing is recorded). */
  run(ctx: ValidatorCtx): Promise<ValidatorResult | null>;
}

export function defineValidator(def: ValidatorDef): ValidatorDef {
  return def;
}

export class RunFailedError extends Error {
  constructor(
    message: string,
    public readonly validator?: string,
  ) {
    super(message);
    this.name = 'RunFailedError';
  }
}
