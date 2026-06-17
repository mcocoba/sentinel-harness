import type { z } from 'zod';
import type { ChatMessage, LlmClient } from './types.js';

export interface JsonAttempt {
  raw: string;
  ok: boolean;
  error?: string;
}

export interface GenerateJsonResult<T> {
  value: T;
  attempts: JsonAttempt[];
}

function stripFences(text: string): string {
  const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  return (fence ? fence[1] : text).trim();
}

/**
 * Generates JSON validated against a Zod schema, retrying with the validation
 * error fed back to the model. Every attempt (including failed ones) is
 * returned so the schema-check validator can persist them.
 */
export async function generateJson<T>(
  client: LlmClient,
  opts: {
    system?: string;
    messages: ChatMessage[];
    schema: z.ZodType<T>;
    maxRetries?: number;
    maxTokens?: number;
  },
): Promise<GenerateJsonResult<T>> {
  const maxRetries = opts.maxRetries ?? 2;
  const attempts: JsonAttempt[] = [];
  const messages: ChatMessage[] = [...opts.messages];

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const result = await client.generate({
      system: opts.system,
      messages,
      maxTokens: opts.maxTokens,
    });
    const raw = result.text;

    let parsed: unknown;
    try {
      parsed = JSON.parse(stripFences(raw));
    } catch (err) {
      attempts.push({ raw, ok: false, error: `Invalid JSON: ${String(err)}` });
      messages.push(
        { role: 'assistant', content: raw },
        { role: 'user', content: `Your reply was not valid JSON (${String(err)}). Reply again with ONLY the JSON object.` },
      );
      continue;
    }

    const check = opts.schema.safeParse(parsed);
    if (check.success) {
      attempts.push({ raw, ok: true });
      return { value: check.data, attempts };
    }
    const issue = check.error.issues
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    attempts.push({ raw, ok: false, error: issue });
    messages.push(
      { role: 'assistant', content: raw },
      { role: 'user', content: `Your JSON failed schema validation: ${issue}. Reply again with ONLY a corrected JSON object.` },
    );
  }

  const last = attempts[attempts.length - 1];
  throw new Error(`generateJson failed after ${attempts.length} attempt(s): ${last?.error}`);
}
