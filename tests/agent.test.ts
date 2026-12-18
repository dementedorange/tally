import { describe, expect, it } from "vitest";
import { TokenBudget } from "../src/agent/budget.js";
import { ask, LIMITS } from "../src/agent/run.js";
import { call, data, deps, ScriptedModel } from "./helpers.js";

describe("agent loop", () => {
  it("calls a tool, then answers from its result", async () => {
    const model = new ScriptedModel([{ toolCalls: [call("sales_summary")] }, { text: "We have 252 invoices so far this year." }]);
    const out = await ask("maya", "how many invoices?", deps(model));
    expect(out.status).toBe("answered");
    expect(out.answer).toContain("252");
    expect(out.steps.map((s) => s.type)).toEqual(["tool_call", "tool_result"]);
    const toolMsg = model.calls[1]!.messages.at(-1)!;
    expect(toolMsg.role).toBe("tool");
  });

  it("only offers the tools a role is granted", async () => {
    const model = new ScriptedModel([{ text: "ok" }]);
    await ask("sam", "hi", deps(model));
    const offered = model.calls[0]!.tools.map((t) => t.name);
    expect(offered).not.toContain("sales_summary");
    expect(offered).toContain("attendance_today");
  });

  it("refuses a tool that was not offered", async () => {
    const model = new ScriptedModel([{ toolCalls: [call("sales_summary")] }, { text: "I can't see sales." }]);
    const out = await ask("sam", "sales?", deps(model));
    expect(out.steps[0]).toMatchObject({ type: "tool_error", tool: "sales_summary" });
    expect(out.status).toBe("answered");
  });

  it("drops scope arguments for people without an all-company view", async () => {
    // lena leads Harbourfront; asking for another company's branch must not widen her view
    const model = new ScriptedModel([{ toolCalls: [call("sales_summary", { company: "fen", branch: "northgate" })] }, { text: "done" }]);
    await ask("lena", "northgate sales", deps(model));
    const result = JSON.parse((model.calls[1]!.messages.at(-1) as { content: string }).content);
    expect(result.rows.map((r: { branch: string }) => r.branch)).toEqual(["Harbourfront"]);
  });

  it("keeps scope arguments for the owner", async () => {
    const model = new ScriptedModel([{ toolCalls: [call("sales_summary", { branch: "northgate" })] }, { text: "done" }]);
    const out = await ask("maya", "northgate sales", deps(model));
    expect(out.steps[0]).toMatchObject({ type: "tool_call", args: { branch: "northgate" } });
  });

  it("rejects bad arguments without running the tool", async () => {
    const model = new ScriptedModel([{ toolCalls: [call("sales_trend", { months: 99 })] }, { text: "sorry" }]);
    const out = await ask("maya", "trend", deps(model));
    expect(out.steps[0]).toMatchObject({ type: "tool_error", tool: "sales_trend" });
  });

  it("asks again when the answer has a figure the data doesn't back, then withholds", async () => {
    const model = new ScriptedModel([{ toolCalls: [call("sales_summary")] }, { text: "Sales are about 1,000,000." }, { text: "Still 1,000,000." }]);
    const out = await ask("maya", "sales?", deps(model));
    expect(out.steps.some((s) => s.type === "retry")).toBe(true);
    expect(out.status).toBe("withheld");
    expect(out.answer).not.toContain("1,000,000");
  });

  it("stops after the round limit", async () => {
    const loop = Array.from({ length: 10 }, (_, i) => ({ toolCalls: [call("sales_trend", {}, `c${i}`)] }));
    const model = new ScriptedModel(loop);
    const out = await ask("maya", "keep going", deps(model));
    expect(out.rounds).toBe(LIMITS.maxRounds);
    expect(out.status).toBe("refused");
  });

  it("skips tool calls past the per-round limit", async () => {
    const many = Array.from({ length: 6 }, (_, i) => call("staff_headcount", {}, `c${i}`));
    const model = new ScriptedModel([{ toolCalls: many }, { text: "ok" }]);
    const out = await ask("maya", "headcount", deps(model));
    expect(out.steps.filter((s) => s.type === "tool_call")).toHaveLength(LIMITS.maxCallsPerRound);
  });

  it("refuses unknown users and over-long questions before calling the model", async () => {
    const model = new ScriptedModel([]);
    expect((await ask("nobody", "hi", deps(model))).status).toBe("refused");
    expect((await ask("maya", "x".repeat(2000), deps(model))).status).toBe("refused");
    expect(model.calls).toHaveLength(0);
  });

  it("stops when the daily budget is used up", async () => {
    const model = new ScriptedModel([{ text: "hi" }]);
    const out = await ask("maya", "hello", deps(model, { budget: new TokenBudget({ perUser: 10, total: 10 }) }));
    expect(out.status).toBe("refused");
    expect(model.calls).toHaveLength(0);
  });
});

describe("tools", () => {
  it("hides small groups in headcount", async () => {
    const model = new ScriptedModel([{ toolCalls: [call("staff_headcount", { groupBy: "department" })] }, { text: "ok" }]);
    await ask("lena", "headcount by department", deps(model));
    const result = JSON.parse((model.calls[1]!.messages.at(-1) as { content: string }).content);
    for (const r of result.rows) expect(r.headcount === "<5" || r.headcount >= 5).toBe(true);
  });

  it("staff only see themselves", async () => {
    const model = new ScriptedModel([{ toolCalls: [call("staff_lookup", { name: "am" })] }, { text: "ok" }]);
    await ask("sam", "find am", deps(model));
    const result = JSON.parse((model.calls[1]!.messages.at(-1) as { content: string }).content);
    expect(result.rows.map((r: { name: string }) => r.name)).toEqual([data.staff.find((p) => p.id === "s04")!.name]);
  });
});
