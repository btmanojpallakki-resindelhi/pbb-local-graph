"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CirclePlus, LayoutList, Map, PanelLeft, Search, Settings, Sparkles, Table2 } from "lucide-react";

type NodeRecord = {
  id: number;
  title: string;
  content: string;
  project: string | null;
  tags: string[];
  source: string | null;
  createdAt: string;
  updatedAt: string;
  searchScore?: number;
  searchSnippet?: string;
};

type NodePayload = {
  title: string;
  content: string;
  project: string;
  tags: string;
  source: string;
};

type SearchMode = "keyword" | "semantic";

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
  const [searchMode, setSearchMode] = useState<SearchMode>("semantic");
  const [draft, setDraft] = useState<NodePayload>(EMPTY_PAYLOAD);
  const [editorMode, setEditorMode] = useState<"empty" | "create" | "edit">("empty");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [activePane, setActivePane] = useState<"feed" | "table" | "skills" | "map" | "new" | "settings">("feed");
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [searchModalQuery, setSearchModalQuery] = useState("");
  const [searchModalResults, setSearchModalResults] = useState<NodeRecord[]>([]);
  const [xaiStatus, setXaiStatus] = useState<"checking" | "configured" | "not-set">("checking");
  const [xaiMaskedKey, setXaiMaskedKey] = useState<string | null>(null);
  const [xaiInput, setXaiInput] = useState("");
  const [xaiEnvPath, setXaiEnvPath] = useState(".env.local");
  const [xaiSaving, setXaiSaving] = useState(false);
  const [xaiMessage, setXaiMessage] = useState<string | null>(null);
  const [xaiError, setXaiError] = useState<string | null>(null);
  const [semanticModeLabel, setSemanticModeLabel] = useState("Checking...");
  const [semanticModel, setSemanticModel] = useState("");
  const [semanticReason, setSemanticReason] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  async function fetchNodes(query = "", mode: SearchMode = searchMode) {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    params.set("mode", mode);
    const qs = params.toString();
    const response = await fetch(`/api/nodes${qs ? `?${qs}` : ""}`);
    const payload = (await response.json()) as { data: NodeRecord[] };
    setNodes(payload.data || []);
  }

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const storedTheme = localStorage.getItem("pbb-theme");
        if (storedTheme === "light" || storedTheme === "dark") {
          setTheme(storedTheme);
          document.documentElement.setAttribute("data-theme", storedTheme);
        }
        const response = await fetch("/api/nodes?mode=semantic");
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

  useEffect(() => {
    if (!showSearchModal) return;
    let cancelled = false;
    async function runSearch() {
      const params = new URLSearchParams();
      if (searchModalQuery.trim()) params.set("q", searchModalQuery.trim());
      params.set("mode", searchMode);
      const response = await fetch(`/api/nodes?${params.toString()}`);
      const payload = (await response.json()) as { data: NodeRecord[] };
      if (!cancelled) {
        setSearchModalResults(payload.data || []);
      }
    }
    void runSearch();
    return () => {
      cancelled = true;
    };
  }, [searchModalQuery, searchMode, showSearchModal]);

  useEffect(() => {
    if (activePane !== "settings") return;
    let cancelled = false;
    async function loadXaiStatus() {
      setXaiStatus("checking");
      try {
        const response = await fetch("/api/settings/xai-key");
        const payload = (await response.json()) as {
          configured?: boolean;
          maskedKey?: string | null;
          envPath?: string;
        };
        if (cancelled) return;
        setXaiStatus(payload.configured ? "configured" : "not-set");
        setXaiMaskedKey(payload.maskedKey ?? null);
        setXaiEnvPath(payload.envPath ?? ".env.local");
        await loadSemanticStatus();
      } catch {
        if (cancelled) return;
        setXaiStatus("not-set");
        setSemanticModeLabel("Local fallback");
        setSemanticModel("");
        setSemanticReason("xAI key not configured");
      }
    }
    void loadXaiStatus();
    return () => {
      cancelled = true;
    };
  }, [activePane]);

  const selectedNode = useMemo(
    () => nodes.find((node) => node.id === selectedId) ?? null,
    [nodes, selectedId]
  );

  function openListOnly() {
    setShowSearchModal(false);
    setActivePane("feed");
    setEditorMode("empty");
    setSelectedId(null);
    setMessage(null);
  }

  function startCreate() {
    setShowSearchModal(false);
    setActivePane("new");
    setEditorMode("create");
    setSelectedId(null);
    setDraft(EMPTY_PAYLOAD);
    setMessage(null);
  }

  function startEdit(node: NodeRecord) {
    setActivePane("feed");
    setEditorMode("edit");
    setSelectedId(node.id);
    setDraft(toPayload(node));
    setMessage(null);
  }

  async function handleSearch(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      await fetchNodes(search, searchMode);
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

    const creating = editorMode === "create";
    const url = creating ? "/api/nodes" : `/api/nodes/${selectedId}`;
    const method = creating ? "POST" : "PUT";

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
      await fetchNodes(search, searchMode);
    } catch {
      setMessage("Refresh failed after save.");
    } finally {
      setLoading(false);
    }
    setSaving(false);
    setMessage(creating ? "Node created." : "Node updated.");
    setEditorMode("edit");
    setSelectedId(payload.data.id);
    setDraft(toPayload(payload.data));
  }

  async function handleModeChange(nextMode: SearchMode) {
    setSearchMode(nextMode);
    setLoading(true);
    try {
      await fetchNodes(search, nextMode);
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteNode() {
    if (!selectedId) return;
    const confirmed = window.confirm("Delete this node permanently?");
    if (!confirmed) return;

    setDeleting(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/nodes/${selectedId}`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || "Delete failed.");
      }
      await fetchNodes(search, searchMode);
      setSelectedId(null);
      setEditorMode("empty");
      setDraft(EMPTY_PAYLOAD);
      setMessage("Node deleted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setDeleting(false);
    }
  }

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    localStorage.setItem("pbb-theme", next);
    document.documentElement.setAttribute("data-theme", next);
  }

  async function loadSemanticStatus() {
    try {
      const response = await fetch("/api/settings/semantic-status");
      const payload = (await response.json()) as {
        label?: string;
        model?: string;
        reason?: string;
      };
      setSemanticModeLabel(payload.label || "Local fallback");
      setSemanticModel(payload.model || "");
      setSemanticReason(payload.reason || "");
    } catch {
      setSemanticModeLabel("Local fallback");
      setSemanticModel("");
      setSemanticReason("Status unavailable");
    }
  }

  async function saveXaiKey() {
    setXaiSaving(true);
    setXaiMessage(null);
    setXaiError(null);
    try {
      const response = await fetch("/api/settings/xai-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: xaiInput }),
      });
      const payload = (await response.json()) as { error?: string; maskedKey?: string | null; envPath?: string };
      if (!response.ok) {
        throw new Error(payload.error || "Failed to save xAI key");
      }
      setXaiStatus("configured");
      setXaiMaskedKey(payload.maskedKey ?? null);
      setXaiEnvPath(payload.envPath ?? ".env.local");
      setXaiInput("");
      setXaiMessage("Saved to .env.local and updated running environment.");
      await loadSemanticStatus();
    } catch (error) {
      setXaiError(error instanceof Error ? error.message : "Failed to save key");
    } finally {
      setXaiSaving(false);
    }
  }

  async function removeXaiKey() {
    setXaiSaving(true);
    setXaiMessage(null);
    setXaiError(null);
    try {
      const response = await fetch("/api/settings/xai-key", { method: "DELETE" });
      const payload = (await response.json()) as { error?: string; envPath?: string };
      if (!response.ok) {
        throw new Error(payload.error || "Failed to remove xAI key");
      }
      setXaiStatus("not-set");
      setXaiMaskedKey(null);
      setXaiInput("");
      setXaiEnvPath(payload.envPath ?? ".env.local");
      setXaiMessage("Removed from .env.local.");
      await loadSemanticStatus();
    } catch (error) {
      setXaiError(error instanceof Error ? error.message : "Failed to remove key");
    } finally {
      setXaiSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-[var(--rah-bg-base)] text-[var(--rah-text-base)]">
      <div className="mx-auto grid min-h-screen max-w-[1500px] grid-cols-[58px_1fr] gap-3 p-3">
        <aside className="rounded-xl border border-[var(--rah-border)] bg-[var(--rah-bg-surface)] p-2">
          <div className="mb-2 flex justify-center">
            <button
              type="button"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] text-[var(--rah-text-secondary)]"
              title="Workspace"
            >
              <PanelLeft size={16} />
            </button>
          </div>

          <div className="flex flex-col gap-1">
            <button
              type="button"
              title="Search"
              onClick={() => {
                setShowSearchModal(true);
              }}
              className={`flex h-10 w-10 items-center justify-center rounded-md border ${
                showSearchModal
                  ? "border-[var(--rah-accent-green)] bg-[var(--rah-accent-green-soft)] text-[var(--rah-accent-green)]"
                  : "border-[var(--rah-border)] text-[var(--rah-text-muted)] hover:border-[var(--rah-border-strong)] hover:bg-[var(--rah-bg-active)]"
              }`}
            >
              <Search size={16} />
            </button>
            <button
              type="button"
              title="Create Node"
              onClick={startCreate}
              className={`flex h-10 w-10 items-center justify-center rounded-md border ${
                activePane === "new"
                  ? "border-[var(--rah-accent-green)] bg-[var(--rah-accent-green-soft)] text-[var(--rah-accent-green)]"
                  : "border-[var(--rah-border)] text-[var(--rah-text-muted)] hover:border-[var(--rah-border-strong)] hover:bg-[var(--rah-bg-active)]"
              }`}
            >
              <CirclePlus size={16} />
            </button>
            <button
              type="button"
              title="Semantic Search"
              onClick={() => {
                void handleModeChange("semantic");
                setShowSearchModal(true);
              }}
              className="flex h-10 w-10 items-center justify-center rounded-md border border-[var(--rah-border)] text-[var(--rah-text-muted)] hover:border-[var(--rah-border-strong)] hover:bg-[var(--rah-bg-active)]"
            >
              <Sparkles size={16} />
            </button>
          </div>

          <div className="my-2 border-t border-[var(--rah-border)]" />

          <div className="flex flex-col gap-1">
            <button
              type="button"
              title="Nodes"
              onClick={openListOnly}
              className={`flex h-10 w-10 items-center justify-center rounded-md border ${
                activePane === "feed"
                  ? "border-[var(--rah-accent-green)] bg-[var(--rah-accent-green-soft)] text-[var(--rah-accent-green)]"
                  : "border-[var(--rah-border)] text-[var(--rah-text-muted)] hover:border-[var(--rah-border-strong)] hover:bg-[var(--rah-bg-active)]"
              }`}
            >
              <LayoutList size={16} />
            </button>
            <button
              type="button"
              title="Skills"
              onClick={() => setActivePane("skills")}
              className={`flex h-10 w-10 items-center justify-center rounded-md border ${
                activePane === "skills"
                  ? "border-[var(--rah-accent-green)] bg-[var(--rah-accent-green-soft)] text-[var(--rah-accent-green)]"
                  : "border-[var(--rah-border)] text-[var(--rah-text-muted)] hover:border-[var(--rah-border-strong)] hover:bg-[var(--rah-bg-active)]"
              }`}
            >
              <BookOpen size={16} />
            </button>
            <button
              type="button"
              title="Map"
              onClick={() => setActivePane("map")}
              className={`flex h-10 w-10 items-center justify-center rounded-md border ${
                activePane === "map"
                  ? "border-[var(--rah-accent-green)] bg-[var(--rah-accent-green-soft)] text-[var(--rah-accent-green)]"
                  : "border-[var(--rah-border)] text-[var(--rah-text-muted)] hover:border-[var(--rah-border-strong)] hover:bg-[var(--rah-bg-active)]"
              }`}
            >
              <Map size={16} />
            </button>
            <button
              type="button"
              title="Table"
              onClick={() => setActivePane("table")}
              className={`flex h-10 w-10 items-center justify-center rounded-md border ${
                activePane === "table"
                  ? "border-[var(--rah-accent-green)] bg-[var(--rah-accent-green-soft)] text-[var(--rah-accent-green)]"
                  : "border-[var(--rah-border)] text-[var(--rah-text-muted)] hover:border-[var(--rah-border-strong)] hover:bg-[var(--rah-bg-active)]"
              }`}
            >
              <Table2 size={16} />
            </button>
          </div>

          <div className="mt-auto flex flex-col gap-1 pt-2">
            <button
              type="button"
              title="Settings"
              onClick={() => setActivePane("settings")}
              className={`flex h-10 w-10 items-center justify-center rounded-md border ${
                activePane === "settings"
                  ? "border-[var(--rah-accent-green)] bg-[var(--rah-accent-green-soft)] text-[var(--rah-accent-green)]"
                  : "border-[var(--rah-border)] text-[var(--rah-text-muted)] hover:border-[var(--rah-border-strong)] hover:bg-[var(--rah-bg-active)]"
              }`}
            >
              <Settings size={16} />
            </button>
          </div>
        </aside>

        <div className="flex min-h-0 flex-col gap-3">
          <header className="rounded-xl border border-[var(--rah-border)] bg-[var(--rah-bg-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">PBB Local Graph</h1>
                <p className="mt-1 text-sm text-[var(--rah-text-muted)]">
                  Local coding memory for review workflows.
                </p>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--rah-text-secondary)] hover:bg-[var(--rah-bg-active)]"
              >
                Theme: {theme}
              </button>
            </div>
          </header>

          {activePane === "table" ? (
            <section className="rounded-xl border border-[var(--rah-border)] bg-[var(--rah-bg-surface)] p-0">
              <div className="flex items-center gap-2 border-b border-[var(--rah-border)] px-3 py-2">
                <input
                  className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                  placeholder="Search in table..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    void fetchNodes(search, searchMode).finally(() => setLoading(false));
                  }}
                  className="rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--rah-text-secondary)] hover:bg-[var(--rah-bg-active)]"
                >
                  Search
                </button>
              </div>

              <div className="grid grid-cols-[80px_2fr_1fr_1.2fr_140px_1fr] gap-3 border-b border-[var(--rah-border)] px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--rah-text-muted)]">
                <span>ID</span>
                <span>Title</span>
                <span>Project</span>
                <span>Tags</span>
                <span>Updated</span>
                <span>Source</span>
              </div>

              <div className="max-h-[68vh] overflow-auto">
                {loading ? (
                  <p className="px-3 py-4 text-sm text-[var(--rah-text-muted)]">Loading table...</p>
                ) : nodes.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-[var(--rah-text-muted)]">No nodes found.</p>
                ) : (
                  nodes.map((node) => (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => {
                        startEdit(node);
                        setActivePane("feed");
                      }}
                      className="grid w-full grid-cols-[80px_2fr_1fr_1.2fr_140px_1fr] gap-3 border-b border-[var(--rah-border)] px-3 py-2 text-left hover:bg-[var(--rah-bg-subtle)]"
                    >
                      <span className="text-xs text-[var(--rah-text-muted)]">#{node.id}</span>
                      <span className="truncate text-sm font-medium text-[var(--rah-text-base)]">{node.title}</span>
                      <span className="truncate text-xs text-[var(--rah-text-secondary)]">{node.project || "—"}</span>
                      <span className="truncate text-xs text-[var(--rah-text-secondary)]">{node.tags.join(", ") || "—"}</span>
                      <span className="text-xs text-[var(--rah-text-muted)]">{prettyDate(node.updatedAt)}</span>
                      <span className="truncate text-xs text-[var(--rah-text-secondary)]">{node.source || "—"}</span>
                    </button>
                  ))
                )}
              </div>
            </section>
          ) : activePane === "skills" ? (
            <section className="rounded-xl border border-[var(--rah-border)] bg-[var(--rah-bg-surface)] p-6">
              <h2 className="text-lg font-semibold text-[var(--rah-text-secondary)]">Skills</h2>
              <p className="mt-2 text-sm text-[var(--rah-text-muted)]">
                Skills pane placeholder. Next step can wire full skills editor.
              </p>
            </section>
          ) : activePane === "map" ? (
            <section className="rounded-xl border border-[var(--rah-border)] bg-[var(--rah-bg-surface)] p-6">
              <h2 className="text-lg font-semibold text-[var(--rah-text-secondary)]">Map</h2>
              <p className="mt-2 text-sm text-[var(--rah-text-muted)]">
                Map pane placeholder. Next step can wire graph visualization.
              </p>
            </section>
          ) : activePane === "settings" ? (
            <section className="rounded-xl border border-[var(--rah-border)] bg-[var(--rah-bg-surface)] p-6">
              <h2 className="text-lg font-semibold text-[var(--rah-text-secondary)]">Settings</h2>
              <div className="mt-3 space-y-4 text-sm">
                <div className="rounded-lg border border-[var(--rah-border)] bg-[var(--rah-bg-subtle)] p-3">
                  <div className="mb-3 rounded-md border border-[var(--rah-border)] bg-[var(--rah-bg-base)] p-2">
                    <p className="text-xs font-medium text-[var(--rah-text-secondary)]">
                      Semantic search engine: <span className="text-[var(--rah-accent-green)]">{semanticModeLabel}</span>
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--rah-text-muted)]">
                      Model: {semanticModel || "n/a"} {semanticReason ? `| ${semanticReason}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-[var(--rah-text-secondary)]">xAI / Grok API Key</p>
                    <span className="text-xs text-[var(--rah-text-muted)]">
                      {xaiStatus === "configured" ? "Configured" : xaiStatus === "checking" ? "Checking..." : "Not configured"}
                    </span>
                  </div>
                  <p className="mt-1 text-[var(--rah-text-muted)]">
                    Optional. Local search works without a key. Save key here to use Grok-powered features when added.
                  </p>
                  <p className="mt-2 text-xs text-[var(--rah-text-muted)]">
                    Environment file: <code>{xaiEnvPath}</code>
                  </p>
                  <div className="mt-3 space-y-2">
                    <input
                      type="password"
                      value={xaiInput}
                      onChange={(event) => setXaiInput(event.target.value)}
                      placeholder={xaiStatus === "configured" ? "Paste new key to replace..." : "gsk_..."}
                      className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-base)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void saveXaiKey()}
                        disabled={xaiSaving || xaiInput.trim().length === 0}
                        className="rounded-md bg-[var(--rah-accent-green)] px-3 py-1.5 text-xs font-semibold text-black disabled:opacity-50"
                      >
                        {xaiSaving ? "Saving..." : xaiStatus === "configured" ? "Replace key" : "Save key"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeXaiKey()}
                        disabled={xaiSaving || xaiStatus !== "configured"}
                        className="rounded-md border border-[var(--rah-border-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--rah-text-secondary)] disabled:opacity-50"
                      >
                        Remove key
                      </button>
                    </div>
                    {xaiMaskedKey ? (
                      <p className="text-xs text-[var(--rah-text-muted)]">
                        Current key: <code>{xaiMaskedKey}</code>
                      </p>
                    ) : null}
                    {xaiMessage ? <p className="text-xs text-emerald-400">{xaiMessage}</p> : null}
                    {xaiError ? <p className="text-xs text-red-400">{xaiError}</p> : null}
                  </div>
                </div>
              </div>
            </section>
          ) : activePane === "new" ? (
            <section className="rounded-xl border border-[var(--rah-border)] bg-[var(--rah-bg-surface)] p-4">
              <h2 className="mb-4 text-base font-semibold text-[var(--rah-text-secondary)]">Create Node</h2>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-medium text-[var(--rah-text-secondary)]">Title</label>
                  <input
                    required
                    className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                    value={draft.title}
                    onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
                    placeholder="Reviewer pattern summary"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-[var(--rah-text-secondary)]">Content</label>
                  <textarea
                    required
                    rows={10}
                    className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                    value={draft.content}
                    onChange={(event) => setDraft((prev) => ({ ...prev, content: event.target.value }))}
                    placeholder="What was asked, why it matters, and example fix."
                  />
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-sm font-medium text-[var(--rah-text-secondary)]">Project</label>
                    <input
                      className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                      value={draft.project}
                      onChange={(event) => setDraft((prev) => ({ ...prev, project: event.target.value }))}
                      placeholder="repo-name"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium text-[var(--rah-text-secondary)]">Tags</label>
                    <input
                      className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                      value={draft.tags}
                      onChange={(event) => setDraft((prev) => ({ ...prev, tags: event.target.value }))}
                      placeholder="review, naming, tests"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium text-[var(--rah-text-secondary)]">Source</label>
                    <input
                      className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                      value={draft.source}
                      onChange={(event) => setDraft((prev) => ({ ...prev, source: event.target.value }))}
                      placeholder="claude-cli / pr-123"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-[var(--rah-accent-green)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Create node"}
                </button>
              </form>
              {message ? <p className="mt-3 text-sm text-[var(--rah-text-secondary)]">{message}</p> : null}
            </section>
          ) : (
            <section className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[380px_1fr]">
            <aside className="rounded-xl border border-[var(--rah-border)] bg-[var(--rah-bg-surface)] p-3">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--rah-text-secondary)]">Nodes</h2>
                <button
                  type="button"
                  onClick={startCreate}
                  className="rounded-md bg-[var(--rah-accent-green)] px-3 py-1.5 text-xs font-semibold text-black hover:opacity-90"
                >
                  New
                </button>
              </div>

              <form onSubmit={handleSearch} className="mb-4 flex gap-2">
                <input
                  ref={searchInputRef}
                  className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                  placeholder="Search title/content/tags"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <button
                  type="submit"
                  className="rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--rah-text-secondary)] hover:bg-[var(--rah-bg-active)]"
                >
                  Go
                </button>
              </form>

              <div className="mb-3 flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleModeChange("semantic")}
                  className={`rounded-full border px-2.5 py-1 ${
                    searchMode === "semantic"
                      ? "border-[var(--rah-accent-green)] bg-[var(--rah-accent-green-soft)] text-[var(--rah-accent-green)]"
                      : "border-[var(--rah-border-strong)] text-[var(--rah-text-muted)] hover:bg-[var(--rah-bg-active)]"
                  }`}
                >
                  Semantic
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange("keyword")}
                  className={`rounded-full border px-2.5 py-1 ${
                    searchMode === "keyword"
                      ? "border-[var(--rah-accent-green)] bg-[var(--rah-accent-green-soft)] text-[var(--rah-accent-green)]"
                      : "border-[var(--rah-border-strong)] text-[var(--rah-text-muted)] hover:bg-[var(--rah-bg-active)]"
                  }`}
                >
                  Keyword
                </button>
              </div>

              <div className="max-h-[68vh] space-y-2 overflow-y-auto pr-1">
                {loading ? (
                  <p className="text-sm text-[var(--rah-text-muted)]">Loading...</p>
                ) : nodes.length === 0 ? (
                  <p className="text-sm text-[var(--rah-text-muted)]">No nodes yet.</p>
                ) : (
                  nodes.map((node) => (
                    <button
                      type="button"
                      key={node.id}
                      onClick={() => startEdit(node)}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        selectedId === node.id
                          ? "border-[var(--rah-accent-green)] bg-[var(--rah-accent-green-soft)]"
                          : "border-[var(--rah-border)] bg-[var(--rah-bg-subtle)] hover:border-[var(--rah-border-strong)]"
                      }`}
                    >
                      <p className="text-sm font-semibold text-[var(--rah-text-base)]">{node.title}</p>
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--rah-text-muted)]">
                        {node.searchSnippet || node.content}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {node.tags.slice(0, 2).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-[var(--rah-border-strong)] bg-[var(--rah-bg-active)] px-2 py-0.5 text-[10px] text-[var(--rah-text-secondary)]"
                          >
                            {tag}
                          </span>
                        ))}
                        <span className="text-[11px] text-[var(--rah-text-muted)]">Updated {prettyDate(node.updatedAt)}</span>
                        {typeof node.searchScore === "number" ? (
                          <span className="text-[11px] text-[var(--rah-text-muted)]">Score {node.searchScore.toFixed(1)}</span>
                        ) : null}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </aside>

            <section className="rounded-xl border border-[var(--rah-border)] bg-[var(--rah-bg-surface)] p-4">
              <h2 className="mb-4 text-base font-semibold text-[var(--rah-text-secondary)]">
                {editorMode === "edit" ? `Edit Node #${selectedId}` : "Details"}
              </h2>

              {editorMode === "empty" ? (
                <div className="flex h-[60vh] items-center justify-center rounded-lg border border-dashed border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)]">
                  <div className="text-center">
                    <p className="text-sm font-medium text-[var(--rah-text-secondary)]">No node selected</p>
                    <p className="mt-1 text-xs text-[var(--rah-text-muted)]">
                      Click any node from the list to open its content, or click New to create one.
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-[var(--rah-text-secondary)]">Title</label>
                <input
                  required
                  className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                  value={draft.title}
                  onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
                  placeholder="Reviewer pattern summary"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-[var(--rah-text-secondary)]">Content</label>
                <textarea
                  required
                  rows={10}
                  className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                  value={draft.content}
                  onChange={(event) => setDraft((prev) => ({ ...prev, content: event.target.value }))}
                  placeholder="What was asked, why it matters, and example fix."
                />
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-sm font-medium text-[var(--rah-text-secondary)]">Project</label>
                  <input
                    className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                    value={draft.project}
                    onChange={(event) => setDraft((prev) => ({ ...prev, project: event.target.value }))}
                    placeholder="repo-name"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-[var(--rah-text-secondary)]">Tags</label>
                  <input
                    className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                    value={draft.tags}
                    onChange={(event) => setDraft((prev) => ({ ...prev, tags: event.target.value }))}
                    placeholder="review, naming, tests"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-[var(--rah-text-secondary)]">Source</label>
                  <input
                    className="w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
                    value={draft.source}
                    onChange={(event) => setDraft((prev) => ({ ...prev, source: event.target.value }))}
                    placeholder="claude-cli / pr-123"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={saving || deleting}
                  className="rounded-md bg-[var(--rah-accent-green)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-60"
                >
                  {saving ? "Saving..." : editorMode === "create" ? "Create node" : "Update node"}
                </button>
                {editorMode === "edit" ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteNode()}
                    disabled={saving || deleting}
                    className="rounded-md border border-red-500/60 px-4 py-2 text-sm font-semibold text-red-300 disabled:opacity-60"
                  >
                    {deleting ? "Deleting..." : "Delete node"}
                  </button>
                ) : null}
                {selectedNode ? (
                  <span className="text-xs text-[var(--rah-text-muted)]">
                    Created {prettyDate(selectedNode.createdAt)} | Updated {prettyDate(selectedNode.updatedAt)}
                  </span>
                ) : null}
              </div>
                </form>
              )}

              {message ? <p className="mt-3 text-sm text-[var(--rah-text-secondary)]">{message}</p> : null}
            </section>
          </section>
          )}
        </div>
      </div>

      {showSearchModal ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-6">
          <div className="mt-12 w-full max-w-2xl rounded-xl border border-[var(--rah-border-strong)] bg-[var(--rah-bg-surface)] p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--rah-text-secondary)]">Search Nodes</h3>
              <button
                type="button"
                onClick={() => setShowSearchModal(false)}
                className="rounded-md border border-[var(--rah-border)] px-2 py-1 text-xs text-[var(--rah-text-muted)] hover:bg-[var(--rah-bg-active)]"
              >
                Close
              </button>
            </div>
            <input
              autoFocus
              className="mb-3 w-full rounded-md border border-[var(--rah-border-strong)] bg-[var(--rah-bg-subtle)] px-3 py-2 text-sm outline-none placeholder:text-[var(--rah-text-muted)] focus:border-[var(--rah-accent-green)]"
              placeholder="Search nodes..."
              value={searchModalQuery}
              onChange={(event) => setSearchModalQuery(event.target.value)}
            />
            <div className="max-h-[50vh] space-y-2 overflow-auto">
              {searchModalResults.length === 0 ? (
                <p className="text-sm text-[var(--rah-text-muted)]">No nodes found.</p>
              ) : (
                searchModalResults.map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => {
                      startEdit(node);
                      setShowSearchModal(false);
                    }}
                    className="w-full rounded-lg border border-[var(--rah-border)] bg-[var(--rah-bg-subtle)] p-3 text-left hover:border-[var(--rah-border-strong)]"
                  >
                    <p className="text-sm font-medium text-[var(--rah-text-base)]">{node.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--rah-text-muted)]">
                      {node.searchSnippet || node.content}
                    </p>
                    {typeof node.searchScore === "number" ? (
                      <p className="mt-1 text-[11px] text-[var(--rah-text-muted)]">Score {node.searchScore.toFixed(1)}</p>
                    ) : null}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
