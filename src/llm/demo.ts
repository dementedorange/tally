import type { Model, ModelReply, ModelRequest } from "./types.js";

// A keyword router that behaves like a (very literal) model, so the agent can be tried
// without an API key. It picks one tool, then reads the summary back in a sentence.
const ROUTES: [RegExp, string, Record<string, unknown>][] = [
  [/unpaid|outstanding|overdue|owe/i, "unpaid_invoices", {}],
  [/trend|month|growing|over time/i, "sales_trend", { months: 6 }],
  [/customer|client/i, "top_customers", { limit: 5 }],
  [/sales|revenue|sold|invoice/i, "sales_summary", {}],
  [/late/i, "late_arrivals", {}],
  [/attendance|present|absent|leave|today/i, "attendance_today", {}],
  [/headcount|how many (people|staff)|team size/i, "staff_headcount", {}],
];

export class DemoModel implements Model {
  readonly id = "demo";

  async complete(req: ModelRequest): Promise<ModelReply> {
    const last = req.messages.at(-1);
    const usage = { inputTokens: 0, outputTokens: 0 };
    if (last?.role === "tool") {
      const result = JSON.parse(last.content) as { summary?: Record<string, unknown>; error?: string };
      if (result.error) return { text: `I couldn't get that: ${result.error}.`, toolCalls: [], usage };
      const parts = Object.entries(result.summary ?? {}).map(([k, v]) => `${k}: ${v}`);
      return { text: parts.length ? `From ${last.name}: ${parts.join(", ")}.` : `${last.name} returned no summary.`, toolCalls: [], usage };
    }
    const q = last?.role === "user" ? last.content : "";
    const offered = new Set(req.tools.map((t) => t.name));
    const route = ROUTES.find(([re, name]) => re.test(q) && offered.has(name));
    if (!route) return { text: "In demo mode I can answer questions about sales, customers, unpaid invoices, attendance and headcount.", toolCalls: [], usage };
    return { text: "", toolCalls: [{ id: "demo_1", name: route[1], args: route[2] }], usage };
  }
}
