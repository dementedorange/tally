import { attendanceToday, headcount, lateArrivals, staffLookup } from "./people.js";
import { salesSummary, salesTrend, topCustomers, unpaidInvoices } from "./sales.js";
import type { Tool } from "./types.js";

export const TOOLS: readonly Tool[] = [salesSummary, salesTrend, topCustomers, unpaidInvoices, attendanceToday, lateArrivals, headcount, staffLookup];

export type { Tool, ToolResult } from "./types.js";
