import type { Dataset, User } from "../data/dataset.js";
import type { Tool } from "../tools/types.js";
import { ROLES, type Scope } from "./roles.js";
import { resolveView, type View } from "./scope.js";

export type Access = { tool: Tool; scope: Scope; view: View };

/** The tools this person may use, each with the view of the data they get through it. */
export function menuFor(user: User, tools: readonly Tool[], data: Dataset): Map<string, Access> {
  const me = data.staff.find((p) => p.id === user.staffId);
  const grants = ROLES[user.role] ?? {};
  const menu = new Map<string, Access>();
  if (!me) return menu;
  for (const tool of tools) {
    const scope = grants[tool.topic];
    if (scope) menu.set(tool.name, { tool, scope, view: resolveView(scope, me) });
  }
  return menu;
}

export type Checked = { ok: true; args: Record<string, unknown>; dropped: string[] } | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Validates a tool call from the model. Scope arguments are dropped unless the person can see everything. */
export function checkCall(access: Access | undefined, raw: unknown): Checked {
  if (!access) return { ok: false, error: "that tool is not available to you" };
  if (raw !== undefined && !isObject(raw)) return { ok: false, error: "arguments must be an object" };
  const given = raw ?? {};
  const strip = access.scope === "all" ? [] : access.tool.scopeArgs;
  const dropped = Object.keys(given).filter((k) => strip.includes(k));
  const kept = Object.fromEntries(Object.entries(given).filter(([k]) => !strip.includes(k)));
  const parsed = access.tool.schema.safeParse(kept);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.map((i) => `${i.path.join(".") || "args"}: ${i.message}`).join("; ") };
  return { ok: true, args: parsed.data as Record<string, unknown>, dropped };
}
