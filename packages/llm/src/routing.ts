import { loadEnv } from '@sentinel/core';
import { AnthropicChatClient } from './providers/anthropic.js';
import { MockChatClient } from './providers/mock.js';
import { OpenAiCompatibleChatClient } from './providers/openai-chat.js';
import { instrument } from './instrument.js';
import type { LlmClient, ModelRole } from './types.js';

/**
 * Model routing by role. Changing a model = editing ONE line here
 * (or overriding via env: MODEL_ORCHESTRATION="openai:gpt-4o", or
 * MODEL_ROUTING='{"analysis":"lmstudio:qwen2.5-14b-instruct"}').
 *
 * Deliberate rule: `validation` (the judge) runs on a DIFFERENT provider than
 * `analysis` — cross-model criticism is part of the design, not an accident.
 */
const DEFAULT_ROUTING: Record<ModelRole, string> = {
  orchestration: 'anthropic:claude-sonnet-4-6',
  classification: 'openai:gpt-4o-mini',
  analysis: 'openai:gpt-4o',
  validation: 'anthropic:claude-haiku-4-5',
};

export interface ResolvedRoute {
  provider: string;
  model: string;
}

export function resolveRouting(): Record<ModelRole, ResolvedRoute> {
  loadEnv();
  if ((process.env.LLM_MODE ?? 'mock') === 'mock') {
    const mock = { provider: 'mock', model: 'policy-v1' };
    return { orchestration: mock, classification: mock, analysis: mock, validation: mock };
  }

  let routingOverride: Record<string, string> = {};
  if (process.env.MODEL_ROUTING) {
    try {
      routingOverride = JSON.parse(process.env.MODEL_ROUTING) as Record<string, string>;
    } catch {
      console.warn('[llm] MODEL_ROUTING is not valid JSON — ignoring');
    }
  }

  const resolved = {} as Record<ModelRole, ResolvedRoute>;
  for (const role of Object.keys(DEFAULT_ROUTING) as ModelRole[]) {
    const spec =
      process.env[`MODEL_${role.toUpperCase()}`] ?? routingOverride[role] ?? DEFAULT_ROUTING[role];
    const sep = spec.indexOf(':');
    const provider = sep === -1 ? spec : spec.slice(0, sep);
    const model = sep === -1 ? '' : spec.slice(sep + 1);
    resolved[role] = hasCredentials(provider)
      ? { provider, model }
      : warnAndMock(role, provider);
  }
  return resolved;
}

function hasCredentials(provider: string): boolean {
  if (provider === 'openai') return Boolean(process.env.OPENAI_API_KEY);
  if (provider === 'anthropic') return Boolean(process.env.ANTHROPIC_API_KEY);
  return true; // lmstudio (local) and mock need no key
}

const warned = new Set<string>();
function warnAndMock(role: ModelRole, provider: string): ResolvedRoute {
  if (!warned.has(provider)) {
    warned.add(provider);
    console.warn(`[llm] no credentials for provider '${provider}' — role '${role}' falls back to mock`);
  }
  return { provider: 'mock', model: 'policy-v1' };
}

const clients = new Map<string, LlmClient>();

function createClient(route: ResolvedRoute): LlmClient {
  const key = `${route.provider}:${route.model}`;
  const cached = clients.get(key);
  if (cached) return cached;

  let client: LlmClient;
  switch (route.provider) {
    case 'mock':
      client = new MockChatClient();
      break;
    case 'openai':
      client = new OpenAiCompatibleChatClient({
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        model: route.model,
        apiKey: process.env.OPENAI_API_KEY,
      });
      break;
    case 'lmstudio':
      client = new OpenAiCompatibleChatClient({
        provider: 'lmstudio',
        baseUrl: process.env.LMSTUDIO_BASE_URL ?? 'http://localhost:1234/v1',
        model: route.model,
      });
      break;
    case 'anthropic':
      client = new AnthropicChatClient(route.model, process.env.ANTHROPIC_API_KEY!);
      break;
    default:
      throw new Error(`Unknown LLM provider: ${route.provider}`);
  }
  clients.set(key, client);
  return client;
}

/** Returns the instrumented chat client for a role. */
export function llmForRole(role: ModelRole): LlmClient {
  const route = resolveRouting()[role];
  return instrument(createClient(route), role);
}

/** The cross-provider check the analyze pipeline logs/enforces. */
export function crossProviderStatus(): { ok: boolean; analysis: string; validation: string } {
  const routing = resolveRouting();
  return {
    ok: routing.analysis.provider !== routing.validation.provider || routing.analysis.provider === 'mock',
    analysis: `${routing.analysis.provider}:${routing.analysis.model}`,
    validation: `${routing.validation.provider}:${routing.validation.model}`,
  };
}
