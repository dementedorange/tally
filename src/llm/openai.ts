import { ModelError, type Message, type Model, type ModelReply, type ModelRequest } from "./types.js";

// Any OpenAI-compatible chat/completions endpoint: OpenAI, Groq, Gemini's OpenAI endpoint, Fireworks, a local vLLM...
// Plain fetch, no SDK, so the request is easy to read and easy to fake in tests.

export const BASE_URLS: Record<string, string> = {
  openai: "https://api.openai.com/v1",
  groq: "https://api.groq.com/openai/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
};

function toOpenAi(m: Message): Record<string, unknown> {
  if (m.role === "tool") return { role: "tool", tool_call_id: m.callId, content: m.content };
  if (m.role === "assistant" && m.toolCalls?.length) {
    return {
      role: "assistant",
      content: m.content || null,
      tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) } })),
    };
  }
  return { role: m.role, content: m.content };
}

function parseArgs(raw: unknown): unknown {
  if (raw == null || raw === "") return {};
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null; // the agent rejects this as bad arguments instead of guessing
  }
}

type Completion = {
  choices?: { message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

export function parseCompletion(json: Completion): ModelReply {
  const msg = json.choices?.[0]?.message;
  if (!msg) throw new ModelError("openai-compatible: reply had no message");
  const u = json.usage;
  return {
    text: msg.content ?? "",
    toolCalls: (msg.tool_calls ?? [])
      .filter((c) => c.function?.name)
      .map((c, i) => ({ id: c.id ?? `call_${i}`, name: c.function!.name!, args: parseArgs(c.function?.arguments) })),
    usage: typeof u?.prompt_tokens === "number" && typeof u.completion_tokens === "number" ? { inputTokens: u.prompt_tokens, outputTokens: u.completion_tokens } : null,
  };
}

export class OpenAiCompatibleModel implements Model {
  readonly id: string;

  constructor(private opts: { apiKey: string; model: string; baseUrl: string; fetchImpl?: typeof fetch; timeoutMs?: number }) {
    this.id = `${new URL(opts.baseUrl).hostname}:${opts.model}`;
  }

  async complete(req: ModelRequest): Promise<ModelReply> {
    const timeout = AbortSignal.timeout(this.opts.timeoutMs ?? 30_000);
    const signal = req.signal ? AbortSignal.any([req.signal, timeout]) : timeout;
    const body = {
      model: this.opts.model,
      max_tokens: req.maxTokens,
      temperature: 0,
      messages: [{ role: "system", content: req.system }, ...req.messages.map(toOpenAi)],
      ...(req.tools.length
        ? { tools: req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })), tool_choice: "auto" }
        : {}),
    };
    let res: Response;
    try {
      res = await (this.opts.fetchImpl ?? fetch)(`${this.opts.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { authorization: `Bearer ${this.opts.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal,
      });
    } catch (e) {
      throw new ModelError(`openai-compatible: ${e instanceof Error ? e.name : "request failed"}`);
    }
    if (!res.ok) throw new ModelError(`openai-compatible: HTTP ${res.status}`);
    return parseCompletion((await res.json()) as Completion);
  }
}
