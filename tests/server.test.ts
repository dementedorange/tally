import request from "supertest";
import { describe, expect, it } from "vitest";
import { DemoModel } from "../src/llm/demo.js";
import { createApp } from "../src/server.js";
import { deps } from "./helpers.js";

describe("http", () => {
  const app = createApp(deps(new DemoModel()));

  it("answers a question", async () => {
    const res = await request(app).post("/ask").set("x-user", "omar").send({ question: "how are sales?" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("answered");
    expect(res.body.steps[0]).toMatchObject({ type: "tool_call", tool: "sales_summary" });
  });

  it("needs a user and a question", async () => {
    expect((await request(app).post("/ask").send({ question: "hi" })).status).toBe(401);
    expect((await request(app).post("/ask").set("x-user", "omar").send({})).status).toBe(400);
  });
});
