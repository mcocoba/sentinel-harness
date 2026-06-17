/** USD per 1M tokens (input, output). Local and mock providers cost $0. */
const PRICING: Record<string, { input: number; output: number }> = {
  'anthropic:claude-sonnet-4-6': { input: 3, output: 15 },
  'anthropic:claude-haiku-4-5': { input: 1, output: 5 },
  'anthropic:claude-opus-4-8': { input: 5, output: 25 },
  'openai:gpt-4o': { input: 2.5, output: 10 },
  'openai:gpt-4o-mini': { input: 0.15, output: 0.6 },
  'openai:text-embedding-3-small': { input: 0.02, output: 0 },
};

export function estimateCostUsd(
  provider: string,
  model: string,
  promptTokens: number,
  completionTokens: number,
): number {
  const price = PRICING[`${provider}:${model}`];
  if (!price) return 0; // lmstudio, mock, unknown models
  return (promptTokens * price.input + completionTokens * price.output) / 1_000_000;
}
