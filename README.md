# PBB Local Graph

Small local memory system for coding reviews.

Use case: while working in Claude CLI, save review guidance as nodes and search/update them later.

## What this includes

- Local SQLite node store (file at `data/pbb-local-graph.db`)
- Minimal web UI (list + search + create/edit node)
- Node API routes
- MCP server with 4 tools:
  - `create_node`
  - `search_nodes`
  - `get_node`
  - `update_node`

## Quick start

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## API surface

- `GET /api/nodes?q=...` -> list/search nodes
- `POST /api/nodes` -> create node
- `GET /api/nodes/:id` -> fetch one node
- `PUT /api/nodes/:id` -> update one node

### Create example

```bash
curl -X POST http://localhost:3000/api/nodes \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Use explicit naming in handlers",
    "content": "Reviewer asked to avoid util naming and use domain-specific function names.",
    "project": "payments-ui",
    "tags": ["review", "naming"],
    "source": "claude-cli"
  }'
```

## Run MCP server

```bash
npm run mcp:dev
```

This starts a stdio MCP server for local client integration.

## Claude CLI MCP config (example)

Add this in your Claude MCP config:

```json
{
  "mcpServers": {
    "pbb-local-graph": {
      "command": "npm",
      "args": ["run", "mcp:dev"],
      "cwd": "/Users/Shared/pbb-local-graph"
    }
  }
}
```

After reload, Claude can call `create_node`, `search_nodes`, `get_node`, and `update_node`.

## Next phase (optional)

- Add `delete_node`
- Add `create_edge` + simple graph links
- Add URL/YouTube extraction
- Add embeddings for semantic search
