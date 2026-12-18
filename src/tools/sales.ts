import { z } from "zod";
import { inView } from "../policy/scope.js";
import type { Dataset, Invoice } from "../data/dataset.js";
import type { View } from "../policy/scope.js";
import { defineTool } from "./types.js";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const round = (n: number) => Math.round(n * 100) / 100;

function invoicesFor(data: Dataset, view: View, f: { company?: string; branch?: string; from?: string; to?: string }): Invoice[] {
  return data.invoices.filter(
    (i) =>
      inView(view, i) &&
      (!f.company || i.companyId === f.company) &&
      (!f.branch || i.branchId === f.branch) &&
      (!f.from || i.date >= f.from) &&
      (!f.to || i.date <= f.to),
  );
}

const branchName = (data: Dataset, id: string) => data.branches.find((b) => b.id === id)?.name ?? id;

export const salesSummary = defineTool({
  name: "sales_summary",
  description:
    "Total invoiced sales, invoice count and average invoice value for a date range, broken down by branch. " +
    "Dates are inclusive. Leave them out for the whole year to date.",
  topic: "sales",
  scopeArgs: ["company", "branch"],
  schema: z.object({
    from: day.optional(),
    to: day.optional(),
    company: z.string().optional().describe("company id, e.g. lark or fen"),
    branch: z.string().optional().describe("branch id, e.g. riverside"),
  }),
  run(args, view, data) {
    const rows = invoicesFor(data, view, args);
    const total = rows.reduce((a, i) => a + i.amount, 0);
    const byBranch = new Map<string, { total: number; invoices: number }>();
    for (const i of rows) {
      const b = byBranch.get(i.branchId) ?? { total: 0, invoices: 0 };
      b.total += i.amount;
      b.invoices += 1;
      byBranch.set(i.branchId, b);
    }
    return {
      summary: { currency: data.currency, total: round(total), invoices: rows.length, average: rows.length ? round(total / rows.length) : 0 },
      rows: [...byBranch].map(([id, b]) => ({ branch: branchName(data, id), total: round(b.total), invoices: b.invoices })),
    };
  },
});

export const salesTrend = defineTool({
  name: "sales_trend",
  description: "Monthly sales totals for the last N months up to the data date, oldest first.",
  topic: "sales",
  scopeArgs: ["company", "branch"],
  schema: z.object({
    months: z.number().int().min(1).max(12).default(6),
    company: z.string().optional(),
    branch: z.string().optional(),
  }),
  run(args, view, data) {
    const end = data.asOf.slice(0, 7);
    const months: string[] = [];
    const d = new Date(`${end}-01T00:00:00Z`);
    for (let k = args.months - 1; k >= 0; k--) {
      const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - k, 1));
      months.push(m.toISOString().slice(0, 7));
    }
    const rows = invoicesFor(data, view, args);
    return {
      summary: { currency: data.currency },
      rows: months.map((m) => {
        const inMonth = rows.filter((i) => i.date.startsWith(m));
        return { month: m, total: round(inMonth.reduce((a, i) => a + i.amount, 0)), invoices: inMonth.length };
      }),
    };
  },
});

export const topCustomers = defineTool({
  name: "top_customers",
  description: "Customers ranked by total invoiced amount in a date range.",
  topic: "sales",
  scopeArgs: ["company", "branch"],
  schema: z.object({
    limit: z.number().int().min(1).max(20).default(5),
    from: day.optional(),
    to: day.optional(),
    company: z.string().optional(),
    branch: z.string().optional(),
  }),
  run(args, view, data) {
    const totals = new Map<string, number>();
    for (const i of invoicesFor(data, view, args)) totals.set(i.customer, (totals.get(i.customer) ?? 0) + i.amount);
    return {
      summary: { currency: data.currency },
      rows: [...totals]
        .sort((a, b) => b[1] - a[1])
        .slice(0, args.limit)
        .map(([customer, total], k) => ({ rank: k + 1, customer, total: round(total) })),
    };
  },
});

export const unpaidInvoices = defineTool({
  name: "unpaid_invoices",
  description: "Invoices not yet paid that are at least N days old (default 30), oldest first, with the total outstanding.",
  topic: "sales",
  scopeArgs: ["company", "branch"],
  schema: z.object({
    olderThanDays: z.number().int().min(0).max(365).default(30),
    company: z.string().optional(),
    branch: z.string().optional(),
  }),
  run(args, view, data) {
    const cutoff = new Date(`${data.asOf}T00:00:00Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - args.olderThanDays);
    const limit = cutoff.toISOString().slice(0, 10);
    const rows = invoicesFor(data, view, args)
      .filter((i) => !i.paid && i.date <= limit)
      .sort((a, b) => a.date.localeCompare(b.date));
    return {
      summary: { currency: data.currency, outstanding: round(rows.reduce((a, i) => a + i.amount, 0)), invoices: rows.length },
      rows: rows.slice(0, 25).map((i) => ({ invoice: i.id, date: i.date, customer: i.customer, branch: branchName(data, i.branchId), amount: i.amount })),
      ...(rows.length > 25 ? { note: `showing the oldest 25 of ${rows.length}` } : {}),
    };
  },
});
