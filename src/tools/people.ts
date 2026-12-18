import { z } from "zod";
import { staffInView } from "../policy/scope.js";
import { defineTool } from "./types.js";

// Counts below this are shown as "<5" so a small team's numbers can't be used to single someone out.
export const MIN_GROUP = 5;

export const attendanceToday = defineTool({
  name: "attendance_today",
  description: "Attendance on the data date: how many people are present, late, absent or on leave, per branch.",
  topic: "attendance",
  scopeArgs: ["branch"],
  schema: z.object({ branch: z.string().optional() }),
  run(args, view, data) {
    const people = staffInView(data, view).filter((p) => p.active && (!args.branch || p.branchId === args.branch));
    const branches = new Map<string, { present: number; late: number; absent: number; leave: number }>();
    for (const p of people) {
      const a = data.attendance.find((x) => x.staffId === p.id);
      const b = branches.get(p.branchId) ?? { present: 0, late: 0, absent: 0, leave: 0 };
      if (!a || a.status === "absent") b.absent++;
      else if (a.status === "leave") b.leave++;
      else {
        b.present++;
        if (a.checkIn && a.checkIn > data.lateAfter) b.late++;
      }
      branches.set(p.branchId, b);
    }
    const rows = [...branches].map(([id, b]) => ({ branch: data.branches.find((x) => x.id === id)?.name ?? id, ...b }));
    const sum = (k: "present" | "late" | "absent" | "leave") => rows.reduce((a, r) => a + r[k], 0);
    return { summary: { date: data.asOf, present: sum("present"), late: sum("late"), absent: sum("absent"), leave: sum("leave") }, rows };
  },
});

export const lateArrivals = defineTool({
  name: "late_arrivals",
  description: `People who checked in after the late threshold on the data date, with their check-in time.`,
  topic: "attendance",
  scopeArgs: ["branch"],
  schema: z.object({ branch: z.string().optional() }),
  run(args, view, data) {
    const rows = staffInView(data, view)
      .filter((p) => !args.branch || p.branchId === args.branch)
      .flatMap((p) => {
        const a = data.attendance.find((x) => x.staffId === p.id);
        return a?.checkIn && a.checkIn > data.lateAfter ? [{ name: p.name, branch: data.branches.find((b) => b.id === p.branchId)?.name ?? p.branchId, checkIn: a.checkIn }] : [];
      })
      .sort((x, y) => y.checkIn.localeCompare(x.checkIn));
    return { summary: { date: data.asOf, lateAfter: data.lateAfter, late: rows.length }, rows };
  },
});

export const headcount = defineTool({
  name: "staff_headcount",
  description: "Active headcount grouped by branch or department. Groups smaller than 5 are shown as <5.",
  topic: "staff",
  scopeArgs: ["branch"],
  schema: z.object({ groupBy: z.enum(["branch", "department"]).default("branch"), branch: z.string().optional() }),
  run(args, view, data) {
    const people = staffInView(data, view).filter((p) => p.active && (!args.branch || p.branchId === args.branch));
    const groups = new Map<string, number>();
    for (const p of people) {
      const key = args.groupBy === "branch" ? (data.branches.find((b) => b.id === p.branchId)?.name ?? p.branchId) : p.department;
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
    return {
      summary: { total: people.length >= MIN_GROUP ? people.length : "<5" },
      rows: [...groups].map(([group, n]) => ({ group, headcount: n >= MIN_GROUP ? n : "<5" })),
    };
  },
});

export const staffLookup = defineTool({
  name: "staff_lookup",
  description: "Find a colleague by (part of) their name and return their title, branch and department.",
  topic: "staff",
  scopeArgs: [],
  schema: z.object({ name: z.string().min(2).max(60) }),
  run(args, view, data) {
    const q = args.name.toLowerCase();
    const rows = staffInView(data, view)
      .filter((p) => p.active && p.name.toLowerCase().includes(q))
      .slice(0, 10)
      .map((p) => ({ name: p.name, title: p.title, branch: data.branches.find((b) => b.id === p.branchId)?.name ?? p.branchId, department: p.department }));
    return { rows, ...(rows.length === 0 ? { note: "no match among the people you can see" } : {}) };
  },
});
