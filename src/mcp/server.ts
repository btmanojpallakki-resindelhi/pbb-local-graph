import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { createNode, deleteNode, getNodeById, listNodes, updateNode } from "../lib/nodeRepository";

const server = new McpServer({
  name: "pbb-local-graph",
  version: "0.1.0",
});

server.registerTool(
  "create_node",
  {
    title: "Create node",
    description: "Create a local memory node for review learnings.",
    inputSchema: {
      title: z.string().min(1).max(140),
      content: z.string().min(1),
      project: z.string().max(120).optional(),
      tags: z.array(z.string().max(40)).optional(),
      source: z.string().max(120).optional(),
    },
  },
  async ({ title, content, project, tags, source }) => {
    const node = await createNode({ title, content, project, tags, source });
    return {
      content: [{ type: "text", text: `Created node #${node?.id}: ${node?.title}` }],
      structuredContent: { node },
    };
  }
);

server.registerTool(
  "search_nodes",
  {
    title: "Search nodes",
    description: "Search nodes by title/content/tags using keyword or semantic-like ranking.",
    inputSchema: {
      query: z.string().default(""),
      limit: z.number().int().min(1).max(100).default(20),
      mode: z.enum(["keyword", "semantic"]).default("semantic"),
    },
  },
  async ({ query, limit, mode }) => {
    const results = (await listNodes(query, mode)).slice(0, limit);
    return {
      content: [{ type: "text", text: `Found ${results.length} node(s).` }],
      structuredContent: { mode, results },
    };
  }
);

server.registerTool(
  "get_node",
  {
    title: "Get node",
    description: "Get one node by id.",
    inputSchema: {
      id: z.number().int().positive(),
    },
  },
  async ({ id }) => {
    const node = getNodeById(id);
    if (!node) {
      return {
        content: [{ type: "text", text: `Node ${id} not found.` }],
        structuredContent: { node: null },
      };
    }

    return {
      content: [{ type: "text", text: `Loaded node #${node.id}: ${node.title}` }],
      structuredContent: { node },
    };
  }
);

server.registerTool(
  "update_node",
  {
    title: "Update node",
    description: "Update an existing node with new review information.",
    inputSchema: {
      id: z.number().int().positive(),
      title: z.string().min(1).max(140).optional(),
      content: z.string().min(1).optional(),
      project: z.string().max(120).optional(),
      tags: z.array(z.string().max(40)).optional(),
      source: z.string().max(120).optional(),
    },
  },
  async ({ id, ...updates }) => {
    const node = await updateNode(id, updates);
    if (!node) {
      return {
        content: [{ type: "text", text: `Node ${id} not found.` }],
        structuredContent: { node: null },
      };
    }

    return {
      content: [{ type: "text", text: `Updated node #${node.id}: ${node.title}` }],
      structuredContent: { node },
    };
  }
);

server.registerTool(
  "delete_node",
  {
    title: "Delete node",
    description: "Delete an existing node by id.",
    inputSchema: {
      id: z.number().int().positive(),
    },
  },
  async ({ id }) => {
    const deleted = deleteNode(id);
    if (!deleted) {
      return {
        content: [{ type: "text", text: `Node ${id} not found.` }],
        structuredContent: { deleted: false, id },
      };
    }
    return {
      content: [{ type: "text", text: `Deleted node #${id}.` }],
      structuredContent: { deleted: true, id },
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("MCP server failed:", error);
  process.exit(1);
});
