export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface GenerateOptions {
  system?: string;
  messages: ChatMessage[];
  maxTokens?: number;
}

export interface GenerateResult {
  text: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
}

/** A chat client bound to a concrete provider+model. */
export interface LlmClient {
  readonly provider: string;
  readonly model: string;
  generate(opts: GenerateOptions): Promise<GenerateResult>;
}

/** Model roles routed in routing.ts — changing a model = editing one line there. */
export type ModelRole = 'orchestration' | 'classification' | 'analysis' | 'validation';

export const MODEL_ROLES: ModelRole[] = ['orchestration', 'classification', 'analysis', 'validation'];
