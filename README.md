# PBB Local Graph

Small local memory system for coding reviews.

Use case: while working in Claude CLI, save review guidance as nodes and search/update them later.

## What this includes

- Local SQLite node store (file at `data/pbb-local-graph.db`)
- Minimal web UI (dark/light theme, list + create/edit node)
- Node API routes
- Local semantic-like search (FTS + ranking, no OpenAI key required)
- Settings panel to save/remove `XAI_API_KEY` in `.env.local`
- True semantic vector search in `mode=semantic` when OpenAI/xAI-compatible key + embedding model are configured
- MCP server with 5 tools:
  - `create_node`
  - `search_nodes`
  - `get_node`
  - `update_node`
  - `delete_node`

## Quick start

```bash
npm install
npm run dev
```

If you plan to add remote embedding provider later:

```bash
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## API surface

- `GET /api/nodes?q=...&mode=semantic|keyword` -> list/search nodes
- `POST /api/nodes` -> create node
- `GET /api/nodes/:id` -> fetch one node
- `PUT /api/nodes/:id` -> update one node
- `DELETE /api/nodes/:id` -> delete one node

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
cd /Users/Shared/pbb-local-graph
npm run mcp:dev
```

This starts a stdio MCP server for local client integration.

## Connect Claude CLI to this MCP (copy-paste)

### Fast one-command setup (recommended)

```bash
claude mcp add pbb-local-graph -- npm --prefix /Users/Shared/pbb-local-graph run mcp:dev
```

Then restart Claude CLI and verify:

```bash
claude mcp list
```

### 1) Install dependencies

```bash
cd /Users/Shared/pbb-local-graph
npm install
```

Optional (for web UI in parallel):

```bash
cd /Users/Shared/pbb-local-graph
npm run dev
```

### 2) Add MCP server entry in Claude config (manual alternative)

Add this JSON block under `mcpServers` in your Claude MCP config file:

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

### 3) Restart Claude CLI

Fully close and reopen Claude CLI so it reloads MCP config.

### 4) Verify from Claude CLI chat

Ask Claude:

- "List available tools from pbb-local-graph"
- "Create a node titled `MCP smoke test` with content `semantic path test`"
- "Search nodes for `semantic path` using semantic mode"

If config is correct, Claude can call:

- `create_node`
- `search_nodes`
- `get_node`
- `update_node`
- `delete_node`

For `search_nodes`, pass `mode`:
- `semantic` (default): hybrid ranking (OpenAI/xAI-compatible vectors when key exists, local fallback otherwise)
- `keyword`: direct LIKE matching

## API keys and safety

- Current semantic mode is local and does not require an API key.
- You can save/remove `XAI_API_KEY` directly from the app Settings panel.
- For true vector semantic search, set either `OPENAI_API_KEY` or `XAI_API_KEY`.
- Optional overrides: `XAI_EMBEDDING_MODEL`, `XAI_BASE_URL`.
- Never commit real keys.

## Next phase (optional)

- Add `delete_node`
- Add `create_edge` + simple graph links
- Add URL/YouTube extraction
- Add local vector embeddings (Ollama/other local model) for true semantic vectors
