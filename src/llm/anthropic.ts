import Anthropic from "@anthropic-ai/sdk";
import { ModelError, type Message, type Model, type ModelReply, type ModelRequest } from "./types.js";

type Block = Anthropic.ContentBlockParam;

// Anthropic wants tool results as a user turn made of tool_result blocks, and the assistant's
// tool calls as tool_use blocks, so consecutive tool messages get folded into one user turn.
export function toAnthropic(messages: Message[]): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const m of messages) {
    if (m.role === "user") out.push({ role: "user", content: m.content });
    else if (m.role === "assistant") {
      const blocks: Block[] = [];
      if (m.content) blocks.push({ type: "text", text: m.content });
      for (const c of m.toolCalls ?? []) blocks.push({ type: "tool_use", id: c.id, name: c.name, input: (c.args ?? {}) as Record<string, unknown> });
      out.push({ role: "assistant", content: blocks });
    } else {
      const result: Block = { type: "tool_result", tool_use_id: m.callId, content: m.content };
      const last = out.at(-1);
      if (last?.role === "user" && Array.isArray(last.content)) last.content.push(result);
      else out.push({ role: "user", content: [result] });
    }
  }
  return out;
}

export class AnthropicModel implements Model {
  readonly id: string;
  private client: Anthropic;

  constructor(opts: { apiKey: string; model: string }) {
    this.client = new Anthropic({ apiKey: opts.apiKey });
    this.id = `anthropic:${opts.model}`;
    this.model = opts.model;
  }
  private model: string;

  async complete(req: ModelRequest): Promise<ModelReply> {
    try {
      const msg = await this.client.messages.create(
        {
          model: this.model,
          max_tokens: req.maxTokens,
          system: req.system,
          messages: toAnthropic(req.messages),
          tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters as Anthropic.Tool.InputSchema })),
        },
        { signal: req.signal },
      );
      return {
        text: msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""),
        toolCalls: msg.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, args: b.input }] : [])),
        usage: { inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens },
      };
    } catch (e) {
      throw new ModelError(`anthropic: ${e instanceof Error ? e.message : "request failed"}`);
    }
  }
}
