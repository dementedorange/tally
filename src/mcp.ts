// The same tools over the Model Context Protocol (stdio), so Claude Desktop, Cursor or any MCP client
// can use them. The same policy applies: TALLY_USER decides what the client can see.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadDataset } from "./data/dataset.js";
import { checkCall, menuFor } from "./policy/authorize.js";
import { TOOLS } from "./tools/index.js";

const data = loadDataset();
const username = process.env.TALLY_USER ?? "maya";
const user = data.users.find((u) => u.username === username);
if (!user) {
  console.error(`unknown TALLY_USER "${username}"`);
  process.exit(1);
}

const server = new McpServer({ name: "tally", version: "0.4.0" });

for (const [name, access] of menuFor(user, TOOLS, data)) {
  server.registerTool(
    name,
    { description: access.tool.description, inputSchema: access.tool.schema, annotations: { readOnlyHint: true } },
    async (args: unknown) => {
      const checked = checkCall(access, args);
      if (!checked.ok) return { content: [{ type: "text", text: checked.error }], isError: true };
      const out = access.tool.run(checked.args, access.view, data);
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
    },
  );
}

await server.connect(new StdioServerTransport());
