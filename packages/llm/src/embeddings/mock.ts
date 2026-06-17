import { createHash } from 'node:crypto';
import { EMBEDDING_DIMENSIONS } from '@sentinel/core';
import type { EmbeddingProvider } from './types.js';

/** mulberry32 PRNG — small, fast, deterministic for a given 32-bit seed. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic embeddings without network: the vector is a function of the
 * text's sha256, L2-normalized. Same text always yields the same vector, so
 * the offline demo and CI are fully reproducible.
 */
export class MockEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'mock';
  readonly model = `deterministic-${EMBEDDING_DIMENSIONS}`;
  readonly dimensions = EMBEDDING_DIMENSIONS;

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((text) => {
      const digest = createHash('sha256').update(text).digest();
      const seed = digest.readUInt32BE(0);
      const rand = mulberry32(seed);
      const vec = Array.from({ length: this.dimensions }, () => rand() * 2 - 1);
      const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
      return vec.map((v) => v / norm);
    });
  }
}
