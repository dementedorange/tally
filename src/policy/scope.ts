import type { Dataset, Staff } from "../data/dataset.js";
import type { Scope } from "./roles.js";

// A scope pinned to real ids. Tools filter on this and nothing else.
export type View = { companyIds: string[] | null; branchId: string | null; staffId: string | null };

export function resolveView(scope: Scope, me: Staff): View {
  switch (scope) {
    case "all":
      return { companyIds: null, branchId: null, staffId: null };
    case "company":
      return { companyIds: [me.companyId], branchId: null, staffId: null };
    case "branch":
      return { companyIds: [me.companyId], branchId: me.branchId, staffId: null };
    case "own":
      return { companyIds: [me.companyId], branchId: me.branchId, staffId: me.id };
  }
}

export function inView(v: View, row: { companyId: string; branchId: string; staffId?: string }): boolean {
  if (v.companyIds && !v.companyIds.includes(row.companyId)) return false;
  if (v.branchId && row.branchId !== v.branchId) return false;
  if (v.staffId && row.staffId !== v.staffId) return false;
  return true;
}

export function staffInView(data: Dataset, v: View): Staff[] {
  return data.staff.filter((p) => inView(v, { companyId: p.companyId, branchId: p.branchId, staffId: p.id }));
}
