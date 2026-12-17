// What every AI provider must offer. The agents never see a provider's own types.
export type Effort = "low" | "medium" | "high";

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

export interface Tool {
  name: string;
  description: string;
  input_schema: Record<string, unknown>; // JSON Schema of an object
}

export interface JsonRequest {
  system: string;
  user: string;
  schema: Record<string, unknown>;
  effort?: Effort;
  maxTokens: number;
}
export interface JsonReply {
  text: string;
  stop: "ok" | "max_tokens" | "refusal";
  usage: Usage;
}

export interface ToolCall {
  id: string;
  name: string;
  input: unknown;
}
export interface ToolResult {
  id: string;
  content: string;
  isError?: boolean;
}
export interface Turn {
  text: string;
  calls: ToolCall[];
  stop: "ok" | "max_tokens" | "refusal" | "continue"; // continue: call send() again
  usage: Usage;
}
export interface ChatRequest {
  system: string;
  tools: Tool[];
  firstUserMessage: string;
  effort?: Effort;
  maxTokens: number;
}
export interface Chat {
  /** First call: no argument. Later calls: the results of every tool call of the previous turn. */
  send(results?: ToolResult[]): Promise<Turn>;
}

export interface LlmClient {
  label: string;
  model: string;
  json(req: JsonRequest): Promise<JsonReply>;
  chat(req: ChatRequest): Chat;
  listModels(): Promise<string[]>;
}

/** The provider refused or failed the request: re-prompting does not help. */
export class LlmError extends Error {}
export const providerError = (label: string, message: string) => new LlmError(`AI provider error (${label}): ${message}`);
