import { db, validations } from '@sentinel/db';
import type { JsonAttempt } from '@sentinel/llm';
import { defineValidator } from '../harness/types.js';

/**
 * Validates structured output against its Zod schema with retry (max 2),
 * recording every failed attempt — visible in the replay as attempt #N + the
 * exact Zod error before the successful retry.
 */
export const schemaCheck = defineValidator({
  name: 'schema-check',
  description: 'Zod validation of every structured LLM output, recording each failed attempt before the retry.',
  appliesTo: { kind: 'llm' },
  async run(ctx) {
    const attempts = ctx.attempts ?? [];
    if (attempts.length === 0) return null;
    const last = attempts[attempts.length - 1];
    return {
      status: last.ok ? (attempts.length > 1 ? 'warning' : 'passed') : 'failed',
      details: {
        attempts: attempts.map((a, i) => ({
          attempt: i + 1,
          ok: a.ok,
          error: a.error ?? null,
          raw: a.ok ? undefined : a.raw.slice(0, 500),
        })),
      },
    };
  },
});

/** Used by LLM-calling tools to persist their internal generateJson attempts. */
export async function recordSchemaAttempts(
  runId: string,
  purpose: string,
  attempts: JsonAttempt[],
): Promise<void> {
  const last = attempts[attempts.length - 1];
  if (!last) return;
  await db.insert(validations).values({
    runId,
    validator: 'schema-check',
    status: last.ok ? (attempts.length > 1 ? 'warning' : 'passed') : 'failed',
    details: {
      purpose,
      attempts: attempts.map((a, i) => ({
        attempt: i + 1,
        ok: a.ok,
        error: a.error ?? null,
        raw: a.ok ? undefined : a.raw.slice(0, 500),
      })),
    },
  });
}
