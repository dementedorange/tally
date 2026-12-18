import type { z } from "zod";
import type { Dataset } from "../data/dataset.js";
import type { Topic } from "../policy/roles.js";
import type { View } from "../policy/scope.js";

export type ToolResult = { summary?: Record<string, string | number>; rows: Record<string, string | number | null>[]; note?: string };

export type Tool<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  description: string;
  topic: Topic;
  schema: S;
  // Arguments that narrow the data by company or branch. Anyone without an "all" grant gets these
  // removed before the tool runs: the model can ask, but the view comes from the user, not the prompt.
  scopeArgs: string[];
  run(args: z.infer<S>, view: View, data: Dataset): ToolResult;
};

export const defineTool = <S extends z.ZodObject>(t: Tool<S>): Tool => t as unknown as Tool;
