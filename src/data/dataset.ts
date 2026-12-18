import { readFileSync } from "node:fs";

export type Company = { id: string; name: string };
export type Branch = { id: string; companyId: string; name: string };
export type Staff = { id: string; name: string; companyId: string; branchId: string; department: string; title: string; active: boolean };
export type User = { username: string; staffId: string; role: string };
export type Invoice = { id: string; companyId: string; branchId: string; salespersonId: string; customer: string; date: string; amount: number; paid: boolean };
export type Attendance = { staffId: string; status: "present" | "absent" | "leave"; checkIn: string | null };

export type Dataset = {
  asOf: string;
  currency: string;
  lateAfter: string;
  companies: Company[];
  branches: Branch[];
  staff: Staff[];
  users: User[];
  invoices: Invoice[];
  attendance: Attendance[];
};

export function loadDataset(path = new URL("../../data/sample.json", import.meta.url)): Dataset {
  return JSON.parse(readFileSync(path, "utf8")) as Dataset;
}
