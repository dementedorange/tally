// The only shape the agent knows. Each provider adapts its own API to this.

export type ToolSpec = { name: string; description: string; parameters: Record<string, unknown> };
export type ToolCall = { id: string; name: string; args: unknown };

export type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; callId: string; name: string; content: string };

export type ModelRequest = { system: string; messages: Message[]; tools: ToolSpec[]; maxTokens: number; signal?: AbortSignal };

export type Usage = { inputTokens: number; outputTokens: number };
export type ModelReply = { text: string; toolCalls: ToolCall[]; usage: Usage | null };

export interface Model {
  readonly id: string;
  complete(req: ModelRequest): Promise<ModelReply>;
}

export class ModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModelError";
  }
}
