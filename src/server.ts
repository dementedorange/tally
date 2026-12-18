import express from "express";
import { z } from "zod";
import { TokenBudget } from "./agent/budget.js";
import { ask, type Deps } from "./agent/run.js";
import { loadDataset } from "./data/dataset.js";
import { modelFromEnv } from "./llm/index.js";
import { TOOLS } from "./tools/index.js";

const Body = z.object({ question: z.string().min(1).max(4000) });

// Auth is out of scope for the demo: the caller names themselves in x-user.
// In a real deployment this comes from your identity provider, never from the client.
export function createApp(deps: Deps) {
  const app = express();
  app.use(express.json({ limit: "16kb" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true, model: deps.model.id, tools: deps.tools.length });
  });

  app.post("/ask", async (req, res) => {
    const user = req.header("x-user");
    const body = Body.safeParse(req.body);
    if (!user) return res.status(401).json({ error: "missing x-user header" });
    if (!body.success) return res.status(400).json({ error: "body must be { question: string }" });
    const out = await ask(user, body.data.question, deps);
    res.status(out.status === "error" ? 502 : 200).json(out);
  });

  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const deps: Deps = {
    model: modelFromEnv(),
    data: loadDataset(),
    tools: TOOLS,
    budget: new TokenBudget({ perUser: Number(process.env.TALLY_USER_DAILY_TOKENS ?? 200_000), total: Number(process.env.TALLY_DAILY_TOKENS ?? 2_000_000) }),
  };
  const port = Number(process.env.PORT ?? 3000);
  createApp(deps).listen(port, () => console.log(`tally on :${port} using ${deps.model.id}`));
}
