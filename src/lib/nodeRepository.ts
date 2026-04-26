import { getDb } from "./db";
import { CreateNodeInput, NodeRecord, UpdateNodeInput } from "./types";
import { generateXaiEmbedding } from "../services/xai/embeddings";
import { hasPreferredXaiKey } from "../services/storage/xaiKeyServer";

export type SearchMode = "keyword" | "semantic";

interface DbNodeRow {
  id: number;
  title: string;
  content: string;
  project: string | null;
  tags: string;
  source: string | null;
  created_at: string;
  updated_at: string;
}

interface DbEmbeddingRow {
  node_id: number;
  embedding_json: string;
}

function parseTags(raw: string) {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item).trim()).filter(Boolean);
    }
  } catch {
    return [];
  }
  return [];
}

function normalizeTags(tags: string[] | undefined) {
  if (!tags) return [];
  return Array.from(new Set(tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean)));
}

function mapRow(row: DbNodeRow): NodeRecord {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    project: row.project,
    tags: parseTags(row.tags),
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function countOccurrences(haystack: string, needle: string) {
  if (!needle) return 0;
  let count = 0;
  let start = 0;
  while (true) {
    const index = haystack.indexOf(needle, start);
    if (index === -1) break;
    count += 1;
    start = index + needle.length;
  }
  return count;
}

function buildSnippet(content: string, query: string, tokens: string[]) {
  const normalized = content.replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  const lower = normalized.toLowerCase();
  const directIndex = query ? lower.indexOf(query) : -1;
  const fallbackToken = tokens.find((token) => lower.includes(token));
  const tokenIndex = fallbackToken ? lower.indexOf(fallbackToken) : -1;
  const index = directIndex >= 0 ? directIndex : tokenIndex;

  if (index >= 0) {
    const radius = 80;
    const start = Math.max(0, index - radius);
    const end = Math.min(normalized.length, index + radius);
    const prefix = start > 0 ? "..." : "";
    const suffix = end < normalized.length ? "..." : "";
    return `${prefix}${normalized.slice(start, end)}${suffix}`;
  }

  const segments = normalized.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
  const scoredSegments = segments
    .map((segment) => {
      const segmentLower = segment.toLowerCase();
      const tokenHits = tokens.reduce((sum, token) => sum + (segmentLower.includes(token) ? 1 : 0), 0);
      return { segment, tokenHits };
    })
    .sort((a, b) => b.tokenHits - a.tokenHits);

  return scoredSegments[0]?.segment?.slice(0, 160) || normalized.slice(0, 160);
}

function tokenize(query: string) {
  const stopWords = new Set([
    "the",
    "is",
    "a",
    "an",
    "and",
    "or",
    "to",
    "of",
    "for",
    "in",
    "on",
    "with",
    "by",
    "from",
    "how",
    "what",
    "when",
    "where",
  ]);

  return query
    .toLowerCase()
    .split(/[^a-z0-9_]+/g)
    .map((part) => part.trim())
    .filter((part) => part.length > 1 && !stopWords.has(part));
}

function escapeFtsToken(token: string) {
  return token.replace(/"/g, "").replace(/[^a-zA-Z0-9_]/g, "");
}

function computeSemanticScore(node: NodeRecord, rawQuery: string, tokens: string[]) {
  const query = rawQuery.toLowerCase();
  const title = node.title.toLowerCase();
  const content = node.content.toLowerCase();
  const project = (node.project ?? "").toLowerCase();
  const source = (node.source ?? "").toLowerCase();
  const tagText = node.tags.join(" ").toLowerCase();

  let score = 0;

  if (title === query) score += 110;
  if (title.startsWith(query)) score += 80;
  if (title.includes(query)) score += 55;
  if (content.includes(query)) score += 35;
  if (project.includes(query)) score += 20;
  if (tagText.includes(query)) score += 20;
  if (source.includes(query)) score += 12;

  const titleFreq = query ? countOccurrences(title, query) : 0;
  const contentFreq = query ? countOccurrences(content, query) : 0;
  if (titleFreq > 0) score += Math.min(30, titleFreq * 10);
  if (contentFreq > 0) score += Math.min(45, contentFreq * 6);

  let tokenCoverage = 0;
  for (const token of tokens) {
    const inTitle = title.includes(token);
    const inContent = content.includes(token);
    const inProject = project.includes(token);
    const inTags = tagText.includes(token);
    const inSource = source.includes(token);

    if (inTitle || inContent || inProject || inTags || inSource) tokenCoverage += 1;

    if (inTitle) score += 20;
    if (inContent) score += 10 + Math.min(12, countOccurrences(content, token) * 2);
    if (inProject) score += 8;
    if (inTags) score += 12;
    if (inSource) score += 6;
  }

  if (tokenCoverage > 1) {
    score += tokenCoverage * 8;
  }

  if (score > 0) {
    const updated = new Date(node.updatedAt).getTime();
    if (!Number.isNaN(updated)) {
      const ageHours = Math.max(0, (Date.now() - updated) / (1000 * 60 * 60));
      score += Math.max(0, 10 - ageHours / 24);
    }
  }

  return score;
}

function cosineSimilarity(a: number[], b: number[]) {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

function buildEmbeddingInput(node: NodeRecord) {
  const tags = node.tags.length > 0 ? `\nTags: ${node.tags.join(", ")}` : "";
  const project = node.project ? `\nProject: ${node.project}` : "";
  const source = node.source ? `\nSource: ${node.source}` : "";
  return `${node.title}\n\n${node.content.slice(0, 4000)}${project}${tags}${source}`;
}

function parseEmbedding(raw: string) {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((value) => typeof value === "number")) {
      return parsed as number[];
    }
  } catch {
    return null;
  }
  return null;
}

function getEmbeddingRows(nodeIds: number[]) {
  if (nodeIds.length === 0) return new Map<number, number[]>();
  const db = getDb();
  const placeholders = nodeIds.map(() => "?").join(", ");
  const rows = db
    .prepare(
      `SELECT node_id, embedding_json, model
       FROM node_embeddings
       WHERE node_id IN (${placeholders})`
    )
    .all(...nodeIds) as DbEmbeddingRow[];

  const map = new Map<number, number[]>();
  for (const row of rows) {
    const vector = parseEmbedding(row.embedding_json);
    if (vector) {
      map.set(row.node_id, vector);
    }
  }
  return map;
}

function upsertNodeEmbedding(nodeId: number, vector: number[], model: string) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO node_embeddings (node_id, embedding_json, model, created_at, updated_at)
     VALUES (@nodeId, @embeddingJson, @model, @createdAt, @updatedAt)
     ON CONFLICT(node_id) DO UPDATE SET
       embedding_json = excluded.embedding_json,
       model = excluded.model,
       updated_at = excluded.updated_at`
  ).run({
    nodeId,
    embeddingJson: JSON.stringify(vector),
    model,
    createdAt: now,
    updatedAt: now,
  });
}

async function ensureNodeEmbeddings(nodes: NodeRecord[], existing: Map<number, number[]>) {
  const missing = nodes.filter((node) => !existing.has(node.id)).slice(0, 40);
  for (const node of missing) {
    try {
      const { embedding, model } = await generateXaiEmbedding(buildEmbeddingInput(node));
      existing.set(node.id, embedding);
      upsertNodeEmbedding(node.id, embedding, model);
    } catch {
      // Skip failures and keep local search fallback behavior.
    }
  }
}

async function embedNodeIfConfigured(node: NodeRecord | null) {
  if (!node || !hasPreferredXaiKey()) return;
  try {
    const { embedding, model } = await generateXaiEmbedding(buildEmbeddingInput(node));
    upsertNodeEmbedding(node.id, embedding, model);
  } catch {
    // Keep write path resilient even if embedding provider is unavailable.
  }
}

function lexicalSemanticSearch(query: string) {
  const db = getDb();
  const cleanQuery = query.trim();
  const tokens = tokenize(cleanQuery);
  const pattern = `%${cleanQuery}%`;
  const tokenPattern = tokens.map((token) => `%${token}%`);

  const candidates = new Map<number, NodeRecord>();

  const likeRows = db
    .prepare(
      `SELECT id, title, content, project, tags, source, created_at, updated_at
       FROM nodes
       WHERE title LIKE @pattern
          OR content LIKE @pattern
          OR project LIKE @pattern
          OR tags LIKE @pattern
          OR source LIKE @pattern
       ORDER BY datetime(updated_at) DESC
       LIMIT 200`
    )
    .all({ pattern }) as DbNodeRow[];

  for (const row of likeRows) {
    const mapped = mapRow(row);
    candidates.set(mapped.id, mapped);
  }

  if (tokens.length > 0) {
    const tokenSql = tokenPattern
      .map((_, index) => `title LIKE @token${index} OR content LIKE @token${index} OR tags LIKE @token${index}`)
      .join(" OR ");

    const tokenParams = tokenPattern.reduce(
      (acc, value, index) => ({ ...acc, [`token${index}`]: value }),
      {} as Record<string, string>
    );

    const tokenRows = db
      .prepare(
        `SELECT id, title, content, project, tags, source, created_at, updated_at
         FROM nodes
         WHERE ${tokenSql}
         ORDER BY datetime(updated_at) DESC
         LIMIT 200`
      )
      .all(tokenParams) as DbNodeRow[];

    for (const row of tokenRows) {
      const mapped = mapRow(row);
      candidates.set(mapped.id, mapped);
    }
  }

  if (tokens.length > 0) {
    try {
      const ftsQuery = tokens.map((token) => `${escapeFtsToken(token)}*`).filter(Boolean).join(" OR ");
      if (ftsQuery) {
        const ftsRows = db
          .prepare(
            `SELECT n.id, n.title, n.content, n.project, n.tags, n.source, n.created_at, n.updated_at
             FROM nodes_fts f
             JOIN nodes n ON n.id = f.rowid
             WHERE f.nodes_fts MATCH @ftsQuery
             LIMIT 200`
          )
          .all({ ftsQuery }) as DbNodeRow[];

        for (const row of ftsRows) {
          const mapped = mapRow(row);
          candidates.set(mapped.id, mapped);
        }
      }
    } catch {
      // FTS is optional at runtime. LIKE/token search already provides a fallback.
    }
  }

  return Array.from(candidates.values())
    .map((node) => {
      const score = computeSemanticScore(node, cleanQuery.toLowerCase(), tokens);
      const snippet = buildSnippet(node.content, cleanQuery.toLowerCase(), tokens);
      return {
        node: {
          ...node,
          searchScore: Math.round(score * 100) / 100,
          searchSnippet: snippet,
        },
        score,
      };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.node);
}

async function vectorSemanticSearch(query: string) {
  const lexicalResults = lexicalSemanticSearch(query);
  if (lexicalResults.length === 0) return [];

  const queryEmbeddingResult = await generateXaiEmbedding(query.trim());
  const embeddingMap = getEmbeddingRows(lexicalResults.map((node) => node.id));
  await ensureNodeEmbeddings(lexicalResults, embeddingMap);

  const queryVector = queryEmbeddingResult.embedding;
  const maxLexical = Math.max(1, ...lexicalResults.map((node) => node.searchScore ?? 0));
  const enriched = lexicalResults
    .map((node) => {
      const vector = embeddingMap.get(node.id);
      const vectorScore = vector ? cosineSimilarity(queryVector, vector) : 0;
      const lexicalNormalized = (node.searchScore ?? 0) / maxLexical;
      const hybrid = vectorScore * 100 + lexicalNormalized * 30;
      return {
        ...node,
        searchScore: Math.round(hybrid * 100) / 100,
      };
    })
    .sort((a, b) => (b.searchScore ?? 0) - (a.searchScore ?? 0));

  return enriched;
}

export async function listNodes(search?: string, mode: SearchMode = "keyword") {
  const db = getDb();
  if (!search?.trim()) {
    const rows = db
      .prepare(
        `SELECT id, title, content, project, tags, source, created_at, updated_at
         FROM nodes
         ORDER BY datetime(updated_at) DESC`
      )
      .all() as DbNodeRow[];
    return rows.map(mapRow);
  }

  if (mode === "semantic") {
    if (hasPreferredXaiKey()) {
      try {
        return await vectorSemanticSearch(search);
      } catch {
        // Fall back to lexical semantic search when provider/model is unavailable.
      }
    }
    return lexicalSemanticSearch(search);
  }

  const pattern = `%${search.trim()}%`;
  const rows = db
    .prepare(
      `SELECT id, title, content, project, tags, source, created_at, updated_at
       FROM nodes
       WHERE title LIKE @pattern
          OR content LIKE @pattern
          OR project LIKE @pattern
          OR tags LIKE @pattern
       ORDER BY datetime(updated_at) DESC`
    )
    .all({ pattern }) as DbNodeRow[];

  return rows.map(mapRow);
}

export function getNodeById(id: number) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, title, content, project, tags, source, created_at, updated_at
       FROM nodes
       WHERE id = ?`
    )
    .get(id) as DbNodeRow | undefined;

  return row ? mapRow(row) : null;
}

export async function createNode(input: CreateNodeInput) {
  const db = getDb();
  const now = new Date().toISOString();
  const tags = normalizeTags(input.tags);

  const result = db
    .prepare(
      `INSERT INTO nodes (title, content, project, tags, source, created_at, updated_at)
       VALUES (@title, @content, @project, @tags, @source, @createdAt, @updatedAt)`
    )
    .run({
      title: input.title.trim(),
      content: input.content.trim(),
      project: input.project?.trim() || null,
      tags: JSON.stringify(tags),
      source: input.source?.trim() || null,
      createdAt: now,
      updatedAt: now,
    });

  const created = getNodeById(Number(result.lastInsertRowid));
  await embedNodeIfConfigured(created);
  return created;
}

export async function updateNode(id: number, input: UpdateNodeInput) {
  const existing = getNodeById(id);
  if (!existing) return null;

  const nextTitle = input.title?.trim() ?? existing.title;
  const nextContent = input.content?.trim() ?? existing.content;
  const nextProject = input.project !== undefined ? input.project?.trim() || null : existing.project;
  const nextSource = input.source !== undefined ? input.source?.trim() || null : existing.source;
  const nextTags = input.tags ? normalizeTags(input.tags) : existing.tags;
  const now = new Date().toISOString();

  const db = getDb();
  db.prepare(
    `UPDATE nodes
     SET title = @title,
         content = @content,
         project = @project,
         tags = @tags,
         source = @source,
         updated_at = @updatedAt
     WHERE id = @id`
  ).run({
    id,
    title: nextTitle,
    content: nextContent,
    project: nextProject,
    tags: JSON.stringify(nextTags),
    source: nextSource,
    updatedAt: now,
  });

  const updated = getNodeById(id);
  await embedNodeIfConfigured(updated);
  return updated;
}

export function deleteNode(id: number) {
  const db = getDb();
  const existing = getNodeById(id);
  if (!existing) return false;

  const tx = db.transaction((nodeId: number) => {
    db.prepare(`DELETE FROM node_embeddings WHERE node_id = ?`).run(nodeId);
    db.prepare(`DELETE FROM nodes WHERE id = ?`).run(nodeId);
  });

  tx(id);
  return true;
}
