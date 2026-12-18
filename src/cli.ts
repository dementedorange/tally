import { createInterface } from "node:readline";
import { TokenBudget } from "./agent/budget.js";
import { ask } from "./agent/run.js";
import { loadDataset } from "./data/dataset.js";
import { modelFromEnv } from "./llm/index.js";
import { TOOLS } from "./tools/index.js";

const user = process.argv.find((a) => a.startsWith("--user="))?.slice(7) ?? "maya";
const data = loadDataset();
const model = modelFromEnv();
const budget = new TokenBudget({ perUser: 500_000, total: 500_000 });
const rl = createInterface({ input: process.stdin, output: process.stdout });

console.log(`tally (${model.id}) as ${user}. Users in the sample data: ${data.users.map((u) => `${u.username} (${u.role})`).join(", ")}. Ctrl+C to quit.\n`);
rl.setPrompt("> ");
rl.prompt();
for await (const q of rl) {
  if (!q.trim()) {
    rl.prompt();
    continue;
  }
  const out = await ask(user, q, { model, data, tools: TOOLS, budget });
  for (const s of out.steps) {
    if (s.type === "tool_call") console.log(`  -> ${s.tool}(${JSON.stringify(s.args)})${s.dropped ? `  [dropped: ${s.dropped.join(", ")}]` : ""}`);
    if (s.type === "tool_error") console.log(`  !! ${s.tool}: ${s.error}`);
    if (s.type === "retry") console.log(`  .. retry: ${s.reason}`);
  }
  console.log(`\n${out.answer}\n`);
  rl.prompt();
}
