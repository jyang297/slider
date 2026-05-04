import { useCallback, useEffect, useState } from "react";

import {
  createBlankScenario,
  deleteScenario,
  fetchScenarioContent,
  fetchScenarios,
  generateScenario,
  runScenario,
  saveScenarioContent,
} from "../../api";
import type { ScenarioListItem, ScenarioRunResponse } from "../../types";

interface Props {
  onCountChange: (count: number) => void;
}

export default function ScenariosSection({ onCountChange }: Props): JSX.Element {
  const [items, setItems] = useState<ScenarioListItem[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [originalContent, setOriginalContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<ScenarioRunResponse | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [newQuery, setNewQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const reloadList = useCallback(async () => {
    const list = await fetchScenarios();
    setItems(list);
    onCountChange(list.length);
    if (selectedId && !list.find((entry) => entry.id === selectedId)) {
      setSelectedId(null);
      setContent("");
      setOriginalContent("");
    } else if (!selectedId && list.length > 0) {
      setSelectedId(list[0].id);
    }
  }, [onCountChange, selectedId]);

  const reloadContent = useCallback(async (id: string | null) => {
    if (!id) {
      setContent("");
      setOriginalContent("");
      return;
    }
    try {
      const text = await fetchScenarioContent(id);
      setContent(text);
      setOriginalContent(text);
      setRunResult(null);
      setSaveError(null);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    }
  }, []);

  useEffect(() => {
    void reloadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void reloadContent(selectedId);
  }, [selectedId, reloadContent]);

  const dirty = content !== originalContent;

  async function handleSave(): Promise<void> {
    if (!selectedId || !dirty || busy) return;
    setBusy(true);
    setSaveError(null);
    try {
      await saveScenarioContent(selectedId, content);
      setOriginalContent(content);
      await reloadList();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleRun(): Promise<void> {
    if (!selectedId || busy) return;
    if (dirty) {
      // Auto-save before running so the executor reads the latest content
      await handleSave();
    }
    setBusy(true);
    setRunResult(null);
    try {
      const response = await runScenario(selectedId);
      setRunResult(response);
    } catch (error) {
      setRunResult({
        logs: [],
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(mode: "generate" | "blank"): Promise<void> {
    const query = newQuery.trim();
    if (!query || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const response =
        mode === "generate" ? await generateScenario(query) : await createBlankScenario(query);
      if (response.error || !response.id) {
        setCreateError(response.error ?? "creation failed");
        return;
      }
      setShowNew(false);
      setNewQuery("");
      await reloadList();
      setSelectedId(response.id);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : String(error));
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(): Promise<void> {
    if (!selectedId || busy) return;
    if (!window.confirm(`Delete scenario "${selectedId}"? The .md file will be removed from disk.`)) return;
    setBusy(true);
    try {
      await deleteScenario(selectedId);
      setSelectedId(null);
      await reloadList();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  if (!items) {
    return (
      <div>
        <h1 className="section-title">Scenarios</h1>
        <p className="section-sub">Loading…</p>
      </div>
    );
  }

  return (
    <div>
      <h1 className="section-title">Scenarios</h1>
      <p className="section-sub">
        Saved <code>.md</code> plans for <code>uiprobe ask</code>. Edit the YAML frontmatter to
        change the plan; the body is free-form notes for humans. Save runs through schema
        validation before writing to disk.
      </p>

      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button
          className={showNew ? "" : "primary"}
          onClick={() => {
            setShowNew((v) => !v);
            setCreateError(null);
          }}
        >
          {showNew ? "Cancel" : "+ New scenario"}
        </button>
      </div>

      {showNew && (
        <div
          style={{
            marginBottom: 14,
            padding: 14,
            background: "var(--panel)",
            border: "1px solid var(--border)",
            borderRadius: 8,
          }}
        >
          <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
            new scenario
          </div>
          <textarea
            rows={2}
            placeholder="What should this scenario test? e.g. 'verify clicking Delete actually removes the post'"
            value={newQuery}
            onChange={(event) => setNewQuery(event.target.value)}
            disabled={creating}
            style={{ marginBottom: 8 }}
          />
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 11, color: "var(--muted)", marginRight: "auto" }}>
              <strong>Generate</strong> uses the LLM to write the steps + assertions.
              <strong> Empty</strong> writes a stub you fill in by hand.
            </span>
            <button onClick={() => handleCreate("blank")} disabled={creating || !newQuery.trim()}>
              {creating ? "…" : "Empty"}
            </button>
            <button
              className="primary"
              onClick={() => handleCreate("generate")}
              disabled={creating || !newQuery.trim()}
            >
              {creating ? "Generating…" : "Generate"}
            </button>
          </div>
          {createError && (
            <div className="error-banner" style={{ marginTop: 10, marginBottom: 0 }}>
              {createError}
            </div>
          )}
        </div>
      )}

      {items.length === 0 && !showNew && (
        <p className="empty">
          No scenarios yet. Click <strong>+ New scenario</strong> above, or from the CLI:{" "}
          <code>uiprobe ask "verify ..."</code>
        </p>
      )}

      {items.length > 0 && (
        <div className="scenarios-layout">
          <aside className="scenario-list">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`scenario-item ${item.id === selectedId ? "active" : ""}`}
                onClick={() => setSelectedId(item.id)}
              >
                <span className="id">{item.id}</span>
                <span className="meta">
                  {item.steps} step{item.steps === 1 ? "" : "s"}
                  {" · "}
                  {item.assertions} assert{item.assertions === 1 ? "" : "s"}
                  {item.error ? " · invalid" : ""}
                </span>
                {item.query && (
                  <span className="meta" style={{ fontStyle: "italic", marginTop: 2 }}>
                    "{item.query.slice(0, 80)}{item.query.length > 80 ? "…" : ""}"
                  </span>
                )}
              </button>
            ))}
          </aside>

          <section className="scenario-editor">
            <div className="toolbar">
              <span className="id-display">{selectedId ?? "(no scenario selected)"}</span>
              <button
                type="button"
                onClick={handleRun}
                disabled={!selectedId || busy}
                title="Save (if dirty) and run via uiprobe ask --scenario"
              >
                {busy ? "…" : "Run"}
              </button>
              <button
                className="primary"
                type="button"
                onClick={handleSave}
                disabled={!selectedId || !dirty || busy}
              >
                {dirty ? "Save *" : "Save"}
              </button>
              <button
                className="ghost"
                type="button"
                onClick={handleDelete}
                disabled={!selectedId || busy}
              >
                Delete
              </button>
            </div>
            <textarea
              value={content}
              spellCheck={false}
              onChange={(event) => setContent(event.target.value)}
              placeholder={selectedId ? "" : "(select a scenario from the left)"}
              disabled={!selectedId || busy}
            />
            {saveError && (
              <div className="error-banner" style={{ margin: "0 14px 12px" }}>
                {saveError}
              </div>
            )}
            {runResult && <RunResultView response={runResult} />}
          </section>
        </div>
      )}
    </div>
  );
}

function RunResultView({ response }: { response: ScenarioRunResponse }): JSX.Element {
  if (response.error || !response.result) {
    return (
      <div className="scenario-result">
        <div className="status-line">
          <span className="status-pill error">error</span>
        </div>
        <div style={{ color: "var(--danger)" }}>{response.error ?? "no result"}</div>
        {response.logs.length > 0 && (
          <pre style={{ marginTop: 8, fontSize: 11, color: "var(--muted)" }}>
            {response.logs.join("")}
          </pre>
        )}
      </div>
    );
  }
  const r = response.result;
  return (
    <div className="scenario-result">
      <div className="status-line">
        <span className={`status-pill ${r.status}`}>{r.status}</span>
        <span style={{ fontSize: 11, color: "var(--muted)" }}>
          {r.steps.filter((s) => s.ok).length}/{r.steps.length} steps ok ·{" "}
          {r.assertions.filter((a) => a.passed).length}/{r.assertions.length} assertions passed
        </span>
      </div>
      <ul>
        {r.steps.map((step) => (
          <li key={`s-${step.index}`} className={step.ok ? "ok" : "bad"}>
            step {step.index + 1} ({step.kind}) — {step.note}
          </li>
        ))}
        {r.assertions.map((a) => (
          <li key={`a-${a.index}`} className={a.passed ? "ok" : "bad"}>
            {a.kind}: {a.description}
            {a.detail ? ` — ${a.detail}` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}
