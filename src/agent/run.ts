import { z } from "zod";
import type { Dataset } from "../data/dataset.js";
import { ModelError, type Message, type Model, type ToolSpec } from "../llm/types.js";
import { checkCall, menuFor } from "../policy/authorize.js";
import type { Tool } from "../tools/types.js";
import type { TokenBudget } from "./budget.js";
import { unbackedNumbers } from "./grounding.js";
import { systemPrompt } from "./prompt.js";

export const LIMITS = {
  maxRounds: 4, // model calls per question
  maxCallsPerRound: 4, // tool calls the model may make in one reply
  maxQuestionChars: 1000,
  maxToolResultChars: 6000,
  maxOutputTokens: 800,
  timeoutMs: 45_000,
};

export type Step =
  | { type: "tool_call"; tool: string; args: unknown; dropped?: string[] }
  | { type: "tool_result"; tool: string; rows: number }
  | { type: "tool_error"; tool: string; error: string }
  | { type: "retry"; reason: string };

export type Outcome = {
  status: "answered" | "refused" | "withheld" | "error";
  answer: string;
  steps: Step[];
  rounds: number;
  usage: { inputTokens: number; outputTokens: number };
};

export type Deps = { model: Model; data: Dataset; tools: readonly Tool[]; budget: TokenBudget; limits?: Partial<typeof LIMITS> };

const estimate = (msgs: Message[], system: string) => Math.ceil((system.length + JSON.stringify(msgs).length) / 3);

export async function ask(username: string, question: string, deps: Deps): Promise<Outcome> {
  const limits = { ...LIMITS, ...deps.limits };
  const steps: Step[] = [];
  const usage = { inputTokens: 0, outputTokens: 0 };
  let rounds = 0;
  const done = (status: Outcome["status"], answer: string): Outcome => ({ status, answer, steps, rounds, usage });

  const user = deps.data.users.find((u) => u.username === username);
  const me = user && deps.data.staff.find((p) => p.id === user.staffId);
  if (!user || !me) return done("refused", "I don't know who you are, so I can't answer.");
  const q = question.trim();
  if (!q) return done("refused", "Ask me a question first.");
  if (q.length > limits.maxQuestionChars) return done("refused", `Please keep questions under ${limits.maxQuestionChars} characters.`);

  const menu = menuFor(user, deps.tools, deps.data);
  const specs: ToolSpec[] = [...menu.values()].map(({ tool }) => ({
    name: tool.name,
    description: tool.description,
    parameters: z.toJSONSchema(tool.schema) as Record<string, unknown>,
  }));
  const system = systemPrompt(deps.data, { name: me.name, role: user.role });
  const messages: Message[] = [{ role: "user", content: q }];
  const evidence: string[] = [q];
  const signal = AbortSignal.timeout(limits.timeoutMs);
  let retried = false;

  while (rounds < limits.maxRounds) {
    rounds++;
    const hold = estimate(messages, system) + limits.maxOutputTokens;
    if (!deps.budget.reserve(username, hold)) return done("refused", "You've reached today's question limit. Try again tomorrow.");

    let reply;
    try {
      reply = await deps.model.complete({ system, messages, tools: specs, maxTokens: limits.maxOutputTokens, signal });
    } catch (e) {
      deps.budget.settle(username, hold, null);
      return done("error", e instanceof ModelError ? "The model is unavailable right now. Please try again." : "Something went wrong.");
    }
    deps.budget.settle(username, hold, reply.usage);
    if (reply.usage) {
      usage.inputTokens += reply.usage.inputTokens;
      usage.outputTokens += reply.usage.outputTokens;
    }

    if (reply.toolCalls.length === 0) {
      const answer = reply.text.trim();
      const unbacked = unbackedNumbers(answer, evidence);
      if (unbacked.length === 0) return done("answered", answer || "I don't have an answer for that.");
      if (retried || rounds >= limits.maxRounds) return done("withheld", "I couldn't give a reliable answer from the data, so I've left it out. Try asking more specifically.");
      retried = true;
      steps.push({ type: "retry", reason: `figures not in the data: ${unbacked.join(", ")}` });
      messages.push({ role: "assistant", content: answer });
      messages.push({ role: "user", content: `Your answer used figures that are not in the tool results (${unbacked.join(", ")}). Answer again using only figures from the results.` });
      continue;
    }

    messages.push({ role: "assistant", content: reply.text, toolCalls: reply.toolCalls });
    reply.toolCalls.forEach((call, i) => {
      const result = (content: string) => messages.push({ role: "tool", callId: call.id, name: call.name, content });
      if (i >= limits.maxCallsPerRound) {
        result(JSON.stringify({ error: `skipped: at most ${limits.maxCallsPerRound} tool calls per step` }));
        return;
      }
      const access = menu.get(call.name);
      const checked = checkCall(access, call.args);
      if (!checked.ok) {
        steps.push({ type: "tool_error", tool: call.name, error: checked.error });
        result(JSON.stringify({ error: checked.error }));
        return;
      }
      steps.push({ type: "tool_call", tool: call.name, args: checked.args, ...(checked.dropped.length ? { dropped: checked.dropped } : {}) });
      try {
        const out = access!.tool.run(checked.args, access!.view, deps.data);
        let text = JSON.stringify(out);
        if (text.length > limits.maxToolResultChars) text = JSON.stringify({ ...out, rows: out.rows.slice(0, 20), note: "rows cut to 20" });
        evidence.push(text);
        steps.push({ type: "tool_result", tool: call.name, rows: out.rows.length });
        result(text);
      } catch {
        steps.push({ type: "tool_error", tool: call.name, error: "tool failed" });
        result(JSON.stringify({ error: "the tool failed" }));
      }
    });
  }
  return done("refused", "That needed more steps than I'm allowed. Try breaking it into smaller questions.");
}
