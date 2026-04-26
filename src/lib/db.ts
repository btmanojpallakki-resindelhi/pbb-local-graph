import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const DB_PATH = process.env.PBB_GRAPH_DB_PATH || path.join(process.cwd(), "data", "pbb-local-graph.db");

let db: Database.Database | null = null;

function ensureDbDir() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function ensureSchema(connection: Database.Database) {
  connection.exec(`
    CREATE TABLE IF NOT EXISTS nodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      project TEXT,
      tags TEXT NOT NULL DEFAULT '[]',
      source TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_nodes_title ON nodes(title);
    CREATE INDEX IF NOT EXISTS idx_nodes_project ON nodes(project);
    CREATE INDEX IF NOT EXISTS idx_nodes_updated_at ON nodes(updated_at);

    CREATE TABLE IF NOT EXISTS node_embeddings (
      node_id INTEGER PRIMARY KEY,
      embedding_json TEXT NOT NULL,
      model TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(node_id) REFERENCES nodes(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_node_embeddings_updated_at ON node_embeddings(updated_at);

    CREATE VIRTUAL TABLE IF NOT EXISTS nodes_fts USING fts5(
      title,
      content,
      project,
      tags,
      content='nodes',
      content_rowid='id'
    );

    CREATE TRIGGER IF NOT EXISTS nodes_ai AFTER INSERT ON nodes BEGIN
      INSERT INTO nodes_fts(rowid, title, content, project, tags)
      VALUES (new.id, new.title, new.content, new.project, new.tags);
    END;

    CREATE TRIGGER IF NOT EXISTS nodes_ad AFTER DELETE ON nodes BEGIN
      INSERT INTO nodes_fts(nodes_fts, rowid, title, content, project, tags)
      VALUES ('delete', old.id, old.title, old.content, old.project, old.tags);
    END;

    CREATE TRIGGER IF NOT EXISTS nodes_au AFTER UPDATE ON nodes BEGIN
      INSERT INTO nodes_fts(nodes_fts, rowid, title, content, project, tags)
      VALUES ('delete', old.id, old.title, old.content, old.project, old.tags);
      INSERT INTO nodes_fts(rowid, title, content, project, tags)
      VALUES (new.id, new.title, new.content, new.project, new.tags);
    END;
  `);

  connection.exec(`
    INSERT INTO nodes_fts(nodes_fts) VALUES ('rebuild');
  `);
}

export function getDb() {
  if (!db) {
    ensureDbDir();
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    ensureSchema(db);
  }

  return db;
}
