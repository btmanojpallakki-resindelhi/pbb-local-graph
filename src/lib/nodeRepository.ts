import { getDb } from "./db";
import { CreateNodeInput, NodeRecord, UpdateNodeInput } from "./types";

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

export function listNodes(search?: string) {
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

export function createNode(input: CreateNodeInput) {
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

  return getNodeById(Number(result.lastInsertRowid));
}

export function updateNode(id: number, input: UpdateNodeInput) {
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

  return getNodeById(id);
}
