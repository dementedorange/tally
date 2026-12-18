// Generates data/sample.json: a made-up retail group with two companies.
// Deterministic, so the tests and the README examples always see the same numbers.
import { writeFileSync } from "node:fs";

let s = 42;
const rand = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
const pad = (n: number) => String(n).padStart(2, "0");

const companies = [
  { id: "lark", name: "Larkspur Living" },
  { id: "fen", name: "Fennick Tiles" },
];
const branches = [
  { id: "riverside", companyId: "lark", name: "Riverside" },
  { id: "oldtown", companyId: "lark", name: "Old Town" },
  { id: "harbour", companyId: "lark", name: "Harbourfront" },
  { id: "northgate", companyId: "fen", name: "Northgate" },
  { id: "westfield", companyId: "fen", name: "Westfield" },
];
const first = ["Maya", "Omar", "Lena", "Sam", "Priya", "Daniel", "Aisha", "Tom", "Sofia", "Ravi", "Hana", "Lucas", "Nadia", "Ethan", "Zara", "Leo", "Mei", "Yusuf", "Clara", "Arjun", "Ines", "Noah", "Layla", "Felix", "Rosa", "Karim", "Elena", "Ben", "Amira", "Jonas", "Tara", "Victor", "Noor", "Isaac", "Lina", "Marco", "Sara", "Hugo", "Dina", "Adam"];
const last = ["Haddad", "Fischer", "Patel", "Novak", "Silva", "Okafor", "Lind", "Moreau", "Rahman", "Costa", "Weber", "Kaur", "Brennan", "Aziz", "Rossi", "Tanaka"];
const departments = ["Sales", "Design", "Warehouse", "Admin"];

const staff = first.map((f, i) => {
  const branch = branches[i % branches.length]!;
  return {
    id: `s${pad(i + 1)}`,
    name: `${f} ${last[i % last.length]}`,
    companyId: branch.companyId,
    branchId: branch.id,
    department: i < 4 ? "Admin" : pick(departments),
    title: i === 0 ? "Group Director" : i === 1 ? "General Manager" : i === 2 ? "Branch Lead" : "Associate",
    active: rand() > 0.08,
  };
});

const customers = ["Cedar Homes", "Blue Door Studio", "Arbor Builders", "Juniper Hotels", "Greyline Interiors", "Oakmont Developments", "Saltbox Cafe", "Northwind Offices", "Halcyon Villas", "Brightwater Clinic", "Ferris & Lowe", "Kestrel Fitouts"];
const sellers = staff.filter((p) => p.department === "Sales");
const invoices = [];
let n = 1;
for (let month = 1; month <= 11; month++) {
  const count = 18 + Math.floor(rand() * 10);
  for (let k = 0; k < count; k++) {
    const seller = pick(sellers);
    const day = 1 + Math.floor(rand() * 28);
    const amount = Math.round((300 + rand() * 4700) * (seller.companyId === "fen" ? 1.4 : 1));
    const date = `2026-${pad(month)}-${pad(day)}`;
    invoices.push({
      id: `INV-${String(n++).padStart(4, "0")}`,
      companyId: seller.companyId,
      branchId: seller.branchId,
      salespersonId: seller.id,
      customer: pick(customers),
      date,
      amount,
      paid: month < 9 ? rand() > 0.05 : rand() > 0.45,
    });
  }
}

const attendance = staff.filter((p) => p.active).map((p) => {
  const r = rand();
  if (r < 0.08) return { staffId: p.id, status: "leave" as const, checkIn: null };
  if (r < 0.15) return { staffId: p.id, status: "absent" as const, checkIn: null };
  const minutes = 8 * 60 + 30 + Math.floor(rand() * 70);
  return { staffId: p.id, status: "present" as const, checkIn: `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}` };
});

const users = [
  { username: "maya", staffId: "s01", role: "owner" },
  { username: "omar", staffId: "s02", role: "manager" },
  { username: "lena", staffId: "s03", role: "branch_lead" },
  { username: "sam", staffId: "s04", role: "staff" },
];

const data = { asOf: "2026-11-30", currency: "USD", lateAfter: "09:15", companies, branches, staff, users, invoices, attendance };
writeFileSync(new URL("../data/sample.json", import.meta.url), JSON.stringify(data, null, 2) + "\n");
console.log(`wrote ${staff.length} staff, ${invoices.length} invoices`);
