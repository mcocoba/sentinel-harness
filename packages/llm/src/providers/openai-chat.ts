import { postJsonWithRetry } from '../transient.js';
import type { ChatMessage, GenerateOptions, GenerateResult, LlmClient } from '../types.js';

interface OpenAiChatOptions {
  provider: string; // 'openai' | 'lmstudio'
  baseUrl: string;
  model: string;
  apiKey?: string;
}

/** Chat client for any OpenAI-compatible /chat/completions endpoint (OpenAI, LM Studio). */
export class OpenAiCompatibleChatClient implements LlmClient {
  readonly provider: string;
  readonly model: string;
  private readonly baseUrl: string;
  private readonly apiKey?: string;

  constructor(opts: OpenAiChatOptions) {
    this.provider = opts.provider;
    this.model = opts.model;
    this.baseUrl = opts.baseUrl.replace(/\/$/, '');
    this.apiKey = opts.apiKey;
  }

  async generate(opts: GenerateOptions): Promise<GenerateResult> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;

    const messages: ChatMessage[] = opts.system
      ? [{ role: 'system', content: opts.system }, ...opts.messages]
      : opts.messages;

    const res = await postJsonWithRetry(
      `${this.baseUrl}/chat/completions`,
      headers,
      { model: this.model, messages, max_tokens: opts.maxTokens ?? 4096 },
      `${this.provider} chat`,
    );

    const json = (await res.json()) as {
      choices: Array<{ message: { content: string | null } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    return {
      text: json.choices[0]?.message?.content ?? '',
      provider: this.provider,
      model: this.model,
      promptTokens: json.usage?.prompt_tokens ?? 0,
      completionTokens: json.usage?.completion_tokens ?? 0,
    };
  }
}
