import { AsyncLocalStorage } from 'node:async_hooks';
import type { GenerateOptions, GenerateResult, LlmClient, ModelRole } from './types.js';
import type { EmbeddingProvider } from './embeddings/types.js';
import { estimateCostUsd } from './pricing.js';

export interface LlmCallContext {
  runId?: string;
  purpose?: string;
}

const als = new AsyncLocalStorage<LlmCallContext>();

/** Tags every LLM call made inside fn with runId/purpose for telemetry. */
export function withLlmContext<T>(ctx: LlmCallContext, fn: () => Promise<T>): Promise<T> {
  const current = als.getStore() ?? {};
  return als.run({ ...current, ...ctx }, fn);
}

export interface LlmCallRecord {
  runId: string | null;
  purpose: string | null;
  role: string | null;
  provider: string;
  model: string;
  kind: 'generate' | 'embed';
  messages: unknown;
  responseText: string | null;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  costUsd: number;
  ok: boolean;
  error: string | null;
}

/** Where instrumented calls are persisted (the agent wires this to the llm_calls table). */
export type LlmSink = (record: LlmCallRecord) => Promise<void>;

let sink: LlmSink | undefined;

export function setLlmSink(s: LlmSink): void {
  sink = s;
}

async function report(record: LlmCallRecord): Promise<void> {
  if (!sink) return;
  try {
    await sink(record);
  } catch (err) {
    console.error('[llm] telemetry sink failed:', err);
  }
}

/** Wraps a chat client so every generate() lands in llm_calls. Mandatory in the harness. */
export function instrument(client: LlmClient, role: ModelRole): LlmClient {
  return {
    provider: client.provider,
    model: client.model,
    async generate(opts: GenerateOptions): Promise<GenerateResult> {
      const ctx = als.getStore() ?? {};
      const started = Date.now();
      try {
        const result = await client.generate(opts);
        await report({
          runId: ctx.runId ?? null,
          purpose: ctx.purpose ?? null,
          role,
          provider: client.provider,
          model: client.model,
          kind: 'generate',
          messages: { system: opts.system, messages: opts.messages },
          responseText: result.text,
          promptTokens: result.promptTokens,
          completionTokens: result.completionTokens,
          latencyMs: Date.now() - started,
          costUsd: estimateCostUsd(client.provider, client.model, result.promptTokens, result.completionTokens),
          ok: true,
          error: null,
        });
        return result;
      } catch (err) {
        await report({
          runId: ctx.runId ?? null,
          purpose: ctx.purpose ?? null,
          role,
          provider: client.provider,
          model: client.model,
          kind: 'generate',
          messages: { system: opts.system, messages: opts.messages },
          responseText: null,
          promptTokens: 0,
          completionTokens: 0,
          latencyMs: Date.now() - started,
          costUsd: 0,
          ok: false,
          error: String(err),
        });
        throw err;
      }
    },
  };
}

/** Same telemetry for embeddings (kind='embed'). */
export function instrumentEmbeddings(provider: EmbeddingProvider): EmbeddingProvider {
  return {
    name: provider.name,
    model: provider.model,
    dimensions: provider.dimensions,
    async embed(texts: string[]): Promise<number[][]> {
      const ctx = als.getStore() ?? {};
      const started = Date.now();
      const promptTokens = Math.round(texts.reduce((acc, t) => acc + t.length, 0) / 4);
      try {
        const vectors = await provider.embed(texts);
        await report({
          runId: ctx.runId ?? null,
          purpose: ctx.purpose ?? 'embeddings',
          role: 'embeddings',
          provider: provider.name,
          model: provider.model,
          kind: 'embed',
          messages: { inputCount: texts.length },
          responseText: null,
          promptTokens,
          completionTokens: 0,
          latencyMs: Date.now() - started,
          costUsd: estimateCostUsd(provider.name, provider.model, promptTokens, 0),
          ok: true,
          error: null,
        });
        return vectors;
      } catch (err) {
        await report({
          runId: ctx.runId ?? null,
          purpose: ctx.purpose ?? 'embeddings',
          role: 'embeddings',
          provider: provider.name,
          model: provider.model,
          kind: 'embed',
          messages: { inputCount: texts.length },
          responseText: null,
          promptTokens,
          completionTokens: 0,
          latencyMs: Date.now() - started,
          costUsd: 0,
          ok: false,
          error: String(err),
        });
        throw err;
      }
    },
  };
}
