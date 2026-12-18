// Who can ask about what, and how wide their view is.
// A tool belongs to a topic; a role grants a topic at a scope. No grant, no tool in the menu.

export type Topic = "sales" | "attendance" | "staff";
export type Scope = "all" | "company" | "branch" | "own";

export const ROLES: Record<string, Partial<Record<Topic, Scope>>> = {
  owner: { sales: "all", attendance: "all", staff: "all" },
  manager: { sales: "company", attendance: "company", staff: "company" },
  branch_lead: { sales: "branch", attendance: "branch", staff: "branch" },
  staff: { attendance: "own", staff: "own" },
};
