# Tally

**A tool-calling AI agent that answers business questions from live data, and only tells each person what they're allowed to know.**

Ask "how are sales this month?" or "who was late today?" in plain English. Tally picks the right tools, runs them against the data, and answers in a sentence. Every figure in that sentence has to come from a tool result, so it can't invent numbers.

[![ci](https://github.com/dementedorange/tally/actions/workflows/ci.yml/badge.svg)](https://github.com/dementedorange/tally/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Node](https://img.shields.io/badge/Node-22-339933)
![MCP](https://img.shields.io/badge/MCP-server-black)
![License](https://img.shields.io/badge/license-MIT-blue)

> This is an open, cleaned-up version of an assistant I built and run at work, where it answers management's questions from our ERP and Microsoft 365 data. The data here is made up: a small retail group with two companies, five branches, 40 staff and 252 invoices.

```
$ npm run chat -- --user=omar          # demo model, no API key
> how are sales looking?
  -> sales_summary({})
From sales_summary: currency: USD, total: 475452, invoices: 184, average: 2583.98.

> who was late today?
  -> late_arrivals({})
From late_arrivals: date: 2026-11-30, lateAfter: 09:15, late: 7.
```

With a real model the answers read like normal sentences; the tool calls and the checks around them are the same.

Omar manages one of the two companies. If the model asks `sales_summary` for the other company (`{"company": "fen"}`), the argument is dropped before the tool runs and he still gets his own company's figures. The model can ask for anything; what comes back depends on who is asking.

## How it works

```mermaid
flowchart LR
    Q[Question + user] --> G{Checks<br/>user, length, budget}
    G -->|ok| M[Model<br/>Claude / OpenAI / Groq / Gemini]
    M -->|tool calls| P[Policy<br/>menu, scope, zod]
    P --> T[Read-only tools]
    T -->|results| M
    M -->|answer| N{Grounding<br/>every figure backed?}
    N -->|yes| A[Answer + trace]
    N -->|no| R[Ask model to fix once,<br/>then withhold]
```

1. **Menu per person.** Each tool belongs to a topic (sales, attendance, staff). A role grants a topic at a scope: everything, one company, one branch, or only yourself. Tools you have no grant for are never sent to the model.
2. **The view comes from the user, not the prompt.** Arguments that narrow by company or branch are stripped unless you can see everything, then the rest are validated with zod. Bad arguments go back to the model as an error instead of running.
3. **A bounded loop.** At most 4 model rounds and 4 tool calls per round, with a 45-second deadline. Tool output is capped before it goes back into the context.
4. **Grounding check.** Every number in the final answer must appear in a tool result or the question. If one doesn't, the model gets one chance to fix it. If it still doesn't, the answer is withheld rather than shown wrong.
5. **Token budget.** Daily caps per person and in total. Each call reserves its worst case first and settles to the real usage afterwards. If a provider doesn't report usage, a fixed estimate is charged, so a missing number never makes a call free.
6. **Privacy in the tools.** Headcounts below 5 come back as `<5`, so a small team's numbers can't single someone out.

## Run it

Needs Node 20+.

```bash
npm install
npm run chat                    # demo mode, no API key needed
npm run chat -- --user=sam      # try a different role: maya, omar, lena, sam
npm test
```

With a real model:

```bash
cp .env.example .env
# Anthropic
TALLY_PROVIDER=anthropic ANTHROPIC_API_KEY=... TALLY_MODEL=claude-haiku-5-5 npm run chat
# Any OpenAI-compatible API
TALLY_PROVIDER=groq TALLY_API_KEY=... TALLY_MODEL=llama-3.3-70b-versatile npm run chat
TALLY_PROVIDER=gemini TALLY_API_KEY=... TALLY_MODEL=gemini-2.5-flash npm run chat
```

Demo mode is a keyword router that behaves like a very literal model. It's there so the loop, the policy and the HTTP API can be tried and tested without a key.

### HTTP

```bash
npm run dev
curl -s localhost:3000/ask -H 'content-type: application/json' -H 'x-user: lena' \
  -d '{"question":"any unpaid invoices?"}' | jq
```

The response includes the answer, a status (`answered`, `refused`, `withheld`, `error`), every tool call with the arguments that actually ran, and token usage. In the demo the caller names themselves in `x-user`; in a real deployment that comes from your identity provider.

```bash
docker build -t tally . && docker run -p 3000:3000 tally
```

### MCP

The same tools are exposed as an MCP server over stdio, behind the same policy, so Claude Desktop, Cursor or any other MCP client can use them:

```json
{
  "mcpServers": {
    "tally": {
      "command": "npx",
      "args": ["tsx", "/path/to/tally/src/mcp.ts"],
      "env": { "TALLY_USER": "omar" }
    }
  }
}
```

## Layout

```
src/
  agent/    run.ts (the loop), budget.ts, grounding.ts, prompt.ts
  llm/      one interface; Anthropic SDK, OpenAI-compatible fetch, demo
  policy/   roles.ts, scope.ts, authorize.ts
  tools/    sales.ts, people.ts (each tool: zod schema + pure run function)
  server.ts Express API
  mcp.ts    MCP server
  cli.ts    terminal chat
data/       sample.json (generated by scripts/seed.ts)
tests/      loop, policy, providers, budget, grounding, HTTP
```

Adding a tool means writing one object with a name, description, topic, zod schema and `run(args, view, data)`. The model sees it automatically, and the policy applies to it automatically.

## What I'd add next

- Streaming answers over SSE
- Conversation history, with the same caps
- A retrieval tool over policy documents, filtered by the same view
- Per-tool rate limits and an audit log table

## License

MIT
