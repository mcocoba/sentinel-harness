import { loadEnv } from '@sentinel/core';
import { MockEmbeddingProvider } from './embeddings/mock.js';
import { OpenAiCompatibleEmbeddingProvider } from './embeddings/openai-compatible.js';
import type { EmbeddingProvider } from './embeddings/types.js';
import { instrumentEmbeddings } from './instrument.js';

export type { EmbeddingProvider } from './embeddings/types.js';
export { embeddingModelTag } from './embeddings/types.js';
export { MockEmbeddingProvider } from './embeddings/mock.js';
export { OpenAiCompatibleEmbeddingProvider } from './embeddings/openai-compatible.js';

export * from './types.js';
export { generateJson, type GenerateJsonResult, type JsonAttempt } from './json.js';
export {
  instrument,
  instrumentEmbeddings,
  withLlmContext,
  setLlmSink,
  type LlmCallRecord,
  type LlmSink,
} from './instrument.js';
export { estimateCostUsd } from './pricing.js';
export { llmForRole, resolveRouting, crossProviderStatus, type ResolvedRoute } from './routing.js';
export { MockChatClient } from './providers/mock.js';

let instance: EmbeddingProvider | undefined;

/** Returns the (instrumented) embedding provider selected by EMBEDDINGS_PROVIDER. */
export function createEmbeddingProvider(): EmbeddingProvider {
  if (instance) return instance;
  loadEnv();
  const which = process.env.EMBEDDINGS_PROVIDER ?? 'mock';

  let provider: EmbeddingProvider;
  switch (which) {
    case 'mock':
      provider = new MockEmbeddingProvider();
      break;
    case 'openai': {
      const apiKey = process.env.OPENAI_API_KEY;
      if (!apiKey) throw new Error('EMBEDDINGS_PROVIDER=openai requires OPENAI_API_KEY');
      provider = new OpenAiCompatibleEmbeddingProvider({
        name: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        model: process.env.EMBEDDINGS_MODEL ?? 'text-embedding-3-small',
        apiKey,
      });
      break;
    }
    case 'lmstudio':
      provider = new OpenAiCompatibleEmbeddingProvider({
        name: 'lmstudio',
        baseUrl: process.env.LMSTUDIO_BASE_URL ?? 'http://localhost:1234/v1',
        model: process.env.EMBEDDINGS_MODEL ?? 'text-embedding-nomic-embed-text-v1.5',
        padToDimensions: true,
      });
      break;
    default:
      throw new Error(`Unknown EMBEDDINGS_PROVIDER: ${which} (mock | openai | lmstudio)`);
  }
  instance = instrumentEmbeddings(provider);
  return instance;
}
