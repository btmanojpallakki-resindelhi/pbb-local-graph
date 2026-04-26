"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type NodeRecord = {
  id: number;
  title: string;
  content: string;
  project: string | null;
  tags: string[];
  source: string | null;
  createdAt: string;
  updatedAt: string;
};

type NodePayload = {
  title: string;
  content: string;
  project: string;
  tags: string;
  source: string;
};

const EMPTY_PAYLOAD: NodePayload = {
  title: "",
  content: "",
  project: "",
  tags: "",
  source: "claude-cli",
};

function toPayload(node: NodeRecord): NodePayload {
  return {
    title: node.title,
    content: node.content,
    project: node.project ?? "",
    tags: node.tags.join(", "),
    source: node.source ?? "",
  };
}

function parseTags(raw: string) {
  return raw
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function prettyDate(raw: string) {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleString();
}

export default function Home() {
  const [nodes, setNodes] = useState<NodeRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<NodePayload>(EMPTY_PAYLOAD);
  const [isNew, setIsNew] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  async function fetchNodes(query = "") {
    const params = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
    const response = await fetch(`/api/nodes${params}`);
    const payload = (await response.json()) as { data: NodeRecord[] };
    setNodes(payload.data || []);
  }

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const response = await fetch("/api/nodes");
        const payload = (await response.json()) as { data: NodeRecord[] };
        if (cancelled) return;
        setNodes(payload.data || []);
      } catch {
        if (cancelled) return;
        setMessage("Failed to load nodes.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedNode = useMemo(
    () => nodes.find((node) => node.id === selectedId) ?? null,
    [nodes, selectedId]
  );

  function startCreate() {
    setIsNew(true);
    setSelectedId(null);
    setDraft(EMPTY_PAYLOAD);
    setMessage(null);
  }

  function startEdit(node: NodeRecord) {
    setIsNew(false);
    setSelectedId(node.id);
    setDraft(toPayload(node));
    setMessage(null);
  }

  async function handleSearch(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      await fetchNodes(search);
    } catch {
      setMessage("Search failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);

    const body = {
      title: draft.title,
      content: draft.content,
      project: draft.project || null,
      tags: parseTags(draft.tags),
      source: draft.source || null,
    };

    const url = isNew ? "/api/nodes" : `/api/nodes/${selectedId}`;
    const method = isNew ? "POST" : "PUT";

    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const payload = (await response.json()) as { data?: NodeRecord; error?: string };
    if (!response.ok || !payload.data) {
      setMessage(payload.error || "Save failed.");
      setSaving(false);
      return;
    }

    setLoading(true);
    try {
      await fetchNodes(search);
    } catch {
      setMessage("Refresh failed after save.");
    } finally {
      setLoading(false);
    }
    setSaving(false);
    setMessage(isNew ? "Node created." : "Node updated.");
    startEdit(payload.data);
  }

  return (
    <main className="min-h-screen bg-slate-100 text-slate-900">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6">
        <header className="rounded-xl bg-white p-4 shadow-sm">
          <h1 className="text-2xl font-semibold">PBB Local Graph</h1>
          <p className="mt-1 text-sm text-slate-600">
            Save review learnings while working in Claude CLI. Start simple: create, search, and update nodes.
          </p>
        </header>

        <section className="grid gap-4 lg:grid-cols-[360px_1fr]">
          <aside className="rounded-xl bg-white p-4 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Nodes</h2>
              <button
                type="button"
                onClick={startCreate}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
              >
                New
              </button>
            </div>

            <form onSubmit={handleSearch} className="mb-4 flex gap-2">
              <input
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="Search title/content/tags"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <button
                type="submit"
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium"
              >
                Go
              </button>
            </form>

            <div className="max-h-[70vh] space-y-2 overflow-y-auto">
              {loading ? (
                <p className="text-sm text-slate-500">Loading...</p>
              ) : nodes.length === 0 ? (
                <p className="text-sm text-slate-500">No nodes yet.</p>
              ) : (
                nodes.map((node) => (
                  <button
                    type="button"
                    key={node.id}
                    onClick={() => startEdit(node)}
                    className={`w-full rounded-lg border p-3 text-left transition ${
                      selectedId === node.id
                        ? "border-slate-900 bg-slate-50"
                        : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <p className="text-sm font-semibold">{node.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">{node.content}</p>
                    <p className="mt-2 text-[11px] text-slate-500">Updated {prettyDate(node.updatedAt)}</p>
                  </button>
                ))
              )}
            </div>
          </aside>

          <section className="rounded-xl bg-white p-4 shadow-sm">
            <h2 className="mb-4 text-lg font-semibold">{isNew ? "Create Node" : `Edit Node #${selectedId}`}</h2>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium">Title</label>
                <input
                  required
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  value={draft.title}
                  onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
                  placeholder="Reviewer pattern summary"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium">Content</label>
                <textarea
                  required
                  rows={10}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  value={draft.content}
                  onChange={(event) => setDraft((prev) => ({ ...prev, content: event.target.value }))}
                  placeholder="What was asked, why it matters, and example fix."
                />
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-sm font-medium">Project</label>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    value={draft.project}
                    onChange={(event) => setDraft((prev) => ({ ...prev, project: event.target.value }))}
                    placeholder="repo-name"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Tags</label>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    value={draft.tags}
                    onChange={(event) => setDraft((prev) => ({ ...prev, tags: event.target.value }))}
                    placeholder="review, naming, tests"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Source</label>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                    value={draft.source}
                    onChange={(event) => setDraft((prev) => ({ ...prev, source: event.target.value }))}
                    placeholder="claude-cli / pr-123"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  {saving ? "Saving..." : isNew ? "Create node" : "Update node"}
                </button>
                {selectedNode ? (
                  <span className="text-xs text-slate-500">
                    Created {prettyDate(selectedNode.createdAt)} | Updated {prettyDate(selectedNode.updatedAt)}
                  </span>
                ) : null}
              </div>
            </form>

            {message ? <p className="mt-3 text-sm text-slate-600">{message}</p> : null}
          </section>
        </section>
      </div>
    </main>
  );
}
