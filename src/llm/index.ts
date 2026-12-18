import { AnthropicModel } from "./anthropic.js";
import { DemoModel } from "./demo.js";
import { BASE_URLS, OpenAiCompatibleModel } from "./openai.js";
import type { Model } from "./types.js";

// TALLY_PROVIDER = anthropic | openai | groq | gemini | demo
export function modelFromEnv(env: NodeJS.ProcessEnv = process.env): Model {
  const provider = env.TALLY_PROVIDER ?? "demo";
  if (provider === "demo") return new DemoModel();
  if (provider === "anthropic") {
    if (!env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
    return new AnthropicModel({ apiKey: env.ANTHROPIC_API_KEY, model: env.TALLY_MODEL ?? "claude-haiku-5-5" });
  }
  const baseUrl = env.TALLY_BASE_URL ?? BASE_URLS[provider];
  if (!baseUrl) throw new Error(`unknown TALLY_PROVIDER "${provider}"`);
  const apiKey = env.TALLY_API_KEY;
  if (!apiKey) throw new Error("TALLY_API_KEY is not set");
  if (!env.TALLY_MODEL) throw new Error("TALLY_MODEL is not set");
  return new OpenAiCompatibleModel({ apiKey, model: env.TALLY_MODEL, baseUrl });
}

export type { Model } from "./types.js";
