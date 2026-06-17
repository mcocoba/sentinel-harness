import { EMBEDDING_DIMENSIONS } from '@sentinel/core';
import { postJsonWithRetry } from '../transient.js';
import type { EmbeddingProvider } from './types.js';

interface OpenAiCompatibleOptions {
  name: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  /** Pad vectors shorter than EMBEDDING_DIMENSIONS with zeros (local models). */
  padToDimensions?: boolean;
}

/**
 * Embeddings via any OpenAI-compatible /embeddings endpoint (OpenAI itself,
 * LM Studio, etc.). Plain fetch — no SDK.
 */
export class OpenAiCompatibleEmbeddingProvider implements EmbeddingProvider {
  readonly name: string;
  readonly model: string;
  readonly dimensions = EMBEDDING_DIMENSIONS;
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly padToDimensions: boolean;

  constructor(opts: OpenAiCompatibleOptions) {
    this.name = opts.name;
    this.model = opts.model;
    this.baseUrl = opts.baseUrl.replace(/\/$/, '');
    this.apiKey = opts.apiKey;
    this.padToDimensions = opts.padToDimensions ?? false;
  }

  async embed(texts: string[]): Promise<number[][]> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;

    const res = await postJsonWithRetry(
      `${this.baseUrl}/embeddings`,
      headers,
      { model: this.model, input: texts },
      `${this.name} embeddings`,
    );

    const json = (await res.json()) as { data: Array<{ index: number; embedding: number[] }> };
    const vectors = [...json.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);

    return vectors.map((vec) => {
      if (vec.length === this.dimensions) return vec;
      if (vec.length < this.dimensions && this.padToDimensions) {
        // Zero-padding both vectors equally leaves cosine similarity unchanged.
        return [...vec, ...new Array<number>(this.dimensions - vec.length).fill(0)];
      }
      throw new Error(
        `${this.name} returned ${vec.length}-dim vectors; expected ${this.dimensions}` +
          (vec.length < this.dimensions ? '' : ' (model too large for the fixed pgvector column)'),
      );
    });
  }
}
