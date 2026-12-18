import { TokenBudget } from "../src/agent/budget.js";
import type { Deps } from "../src/agent/run.js";
import { loadDataset } from "../src/data/dataset.js";
import type { Model, ModelReply, ModelRequest } from "../src/llm/types.js";
import { TOOLS } from "../src/tools/index.js";

// A model that plays back fixed replies and records what it was sent.
export class ScriptedModel implements Model {
  readonly id = "scripted";
  calls: ModelRequest[] = [];
  constructor(private replies: Partial<ModelReply>[]) {}
  async complete(req: ModelRequest): Promise<ModelReply> {
    this.calls.push(structuredClone({ ...req, signal: undefined }));
    const r = this.replies.shift() ?? { text: "out of script" };
    return { text: r.text ?? "", toolCalls: r.toolCalls ?? [], usage: r.usage === undefined ? { inputTokens: 100, outputTokens: 20 } : r.usage };
  }
}

export const data = loadDataset();

export function deps(model: Model, extra: Partial<Deps> = {}): Deps {
  return { model, data, tools: TOOLS, budget: new TokenBudget({ perUser: 1_000_000, total: 1_000_000 }), ...extra };
}

export const call = (name: string, args: unknown = {}, id = "c1") => ({ id, name, args });
