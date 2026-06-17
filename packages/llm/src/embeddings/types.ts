export interface EmbeddingProvider {
  /** Provider name used in chunks.embedding_model, e.g. 'mock' | 'openai' | 'lmstudio'. */
  readonly name: string;
  readonly model: string;
  readonly dimensions: number;
  embed(texts: string[]): Promise<number[][]>;
}

/** Value stored in chunks.embedding_model so mixed-provider corpora are detectable. */
export function embeddingModelTag(provider: EmbeddingProvider): string {
  return `${provider.name}:${provider.model}`;
}
