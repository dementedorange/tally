import { describe, expect, it } from "vitest";
import { FALLBACK_TOKENS, TokenBudget } from "../src/agent/budget.js";
import { unbackedNumbers } from "../src/agent/grounding.js";
import { toAnthropic } from "../src/llm/anthropic.js";
import { OpenAiCompatibleModel, parseCompletion } from "../src/llm/openai.js";

describe("grounding", () => {
  it("accepts figures that appear in the sources, however they are formatted", () => {
    expect(unbackedNumbers("Total was 160,496 over 64 invoices.", ['{"total":160496,"invoices":64}'])).toEqual([]);
  });
  it("flags figures that don't", () => {
    expect(unbackedNumbers("Roughly 160,000.", ['{"total":160496}'])).toEqual(["160000"]);
  });
});

describe("budget", () => {
  it("settles a reservation to real usage", () => {
    const b = new TokenBudget({ perUser: 1000, total: 5000 }, () => "2026-01-01");
    expect(b.reserve("a", 900)).toBe(true);
    b.settle("a", 900, { inputTokens: 100, outputTokens: 50 });
    expect(b.usedBy("a")).toBe(150);
  });
  it("charges the fallback when usage is missing", () => {
    const b = new TokenBudget({ perUser: 10_000, total: 10_000 }, () => "2026-01-01");
    b.reserve("a", 500);
    b.settle("a", 500, null);
    expect(b.usedBy("a")).toBe(FALLBACK_TOKENS);
  });
  it("resets each day", () => {
    let day = "2026-01-01";
    const b = new TokenBudget({ perUser: 100, total: 100 }, () => day);
    expect(b.reserve("a", 100)).toBe(true);
    expect(b.reserve("a", 1)).toBe(false);
    day = "2026-01-02";
    expect(b.reserve("a", 100)).toBe(true);
  });
});

describe("providers", () => {
  it("folds consecutive tool results into one Anthropic user turn", () => {
    const out = toAnthropic([
      { role: "user", content: "q" },
      { role: "assistant", content: "", toolCalls: [{ id: "a", name: "t", args: {} }, { id: "b", name: "t", args: {} }] },
      { role: "tool", callId: "a", name: "t", content: "1" },
      { role: "tool", callId: "b", name: "t", content: "2" },
    ]);
    expect(out).toHaveLength(3);
    expect(out[2]!.content).toHaveLength(2);
  });

  it("parses OpenAI-style tool calls and treats broken JSON as bad args", () => {
    const r = parseCompletion({
      choices: [{ message: { content: null, tool_calls: [{ id: "x", function: { name: "sales_summary", arguments: "{\"from\":\"2026-01-01\"}" } }, { id: "y", function: { name: "t", arguments: "{oops" } }] } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    });
    expect(r.toolCalls[0]!.args).toEqual({ from: "2026-01-01" });
    expect(r.toolCalls[1]!.args).toBeNull();
    expect(r.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
  });

  it("sends tools in the OpenAI format", async () => {
    let sent: { tools?: unknown[]; messages: unknown[] } | undefined;
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      sent = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ choices: [{ message: { content: "hi" } }] }));
    }) as typeof fetch;
    const m = new OpenAiCompatibleModel({ apiKey: "k", model: "m", baseUrl: "https://example.test/v1", fetchImpl });
    await m.complete({ system: "s", messages: [{ role: "user", content: "q" }], tools: [{ name: "t", description: "d", parameters: { type: "object" } }], maxTokens: 10 });
    expect(sent!.tools).toEqual([{ type: "function", function: { name: "t", description: "d", parameters: { type: "object" } } }]);
    expect(sent!.messages[0]).toEqual({ role: "system", content: "s" });
  });
});
