import { useCallback, useEffect, useState } from "react";

import { fetchState, putKnownSurfaces, streamRun } from "./api";
import FindingsSection from "./components/sections/FindingsSection";
import GraphSection from "./components/sections/GraphSection";
import GuidanceSection from "./components/sections/GuidanceSection";
import ScenariosSection from "./components/sections/ScenariosSection";
import SidebarNav, { type SectionKey } from "./components/SidebarNav";
import SurfacesSection from "./components/sections/SurfacesSection";
import type { Recipe, UiState } from "./types";

function countUnackedSurfaces(state: UiState): number {
  if (!state) return 0;
  const named = surfaceNamesFromRecipe(state.recipe);
  const acked = new Set(state.knownSurfaces);
  return [...named].filter((name) => !acked.has(name)).length;
}

function surfaceNamesFromRecipe(recipe: Recipe): Set<string> {
  const set = new Set<string>();
  for (const modal of recipe.tracked_modals) set.add(modal.name);
  for (const bbox of recipe.tracked_bboxes) set.add(bbox.name);
  for (const check of recipe.checks) {
    for (const focus of check.focus) set.add(focus);
  }
  return set;
}

export default function App(): JSX.Element {
  const [state, setState] = useState<UiState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const [headed, setHeaded] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [section, setSection] = useState<SectionKey>("findings");
  const [scenarioCount, setScenarioCount] = useState(0);

  const reload = useCallback(async () => {
    try {
      const next = await fetchState();
      setState(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const resetAcks = useCallback(async () => {
    if (resetting) return;
    setResetting(true);
    try {
      await putKnownSurfaces([]);
      await reload();
    } finally {
      setResetting(false);
    }
  }, [resetting, reload]);

  const startRun = useCallback(() => {
    if (running) return;
    setRunning(true);
    setLogs([]);
    setShowLogs(false);
    streamRun(
      async (event) => {
        if (event.type === "log") {
          setLogs((prev) => [...prev, event.line ?? ""]);
        } else if (event.type === "done") {
          setRunning(false);
          if (event.error) {
            setLogs((prev) => [...prev, `[error] ${event.error}`]);
            setShowLogs(true);
          }
          await reload();
        }
      },
      { headed: headed || interactive, interactive, mobile },
    );
  }, [running, headed, interactive, mobile, reload]);

  if (error) {
    return (
      <div style={{ padding: 24 }}>
        <div className="error-banner">Failed to load state: {error}</div>
        <p style={{ color: "var(--muted)", fontSize: 13 }}>
          Make sure <code>uiprobe.config.json</code> at your repo root has{" "}
          <code>deck</code> set, and that the deck and recipe directories exist.
        </p>
      </div>
    );
  }

  if (!state) {
    return <div style={{ padding: 24, color: "var(--muted)" }}>Loading…</div>;
  }

  const ackCount = state.knownSurfaces.length;
  const unackedSurfaces = countUnackedSurfaces(state);

  return (
    <>
      <div className="topbar">
        <span className="brand">uiprobe</span>
        <span className="meta">
          {state.config.deckId} · {state.target}
        </span>
        <span className="spacer" />
        <div className="options">
          <label>
            <input
              type="checkbox"
              checked={headed}
              disabled={interactive || running}
              onChange={(event) => setHeaded(event.target.checked)}
            />
            headed
          </label>
          <label title="Open the browser visibly AND prompt for new surfaces during the journey">
            <input
              type="checkbox"
              checked={interactive}
              disabled={running}
              onChange={(event) => setInteractive(event.target.checked)}
            />
            interactive
          </label>
          <label title="Also run the journey on a 390×844 mobile viewport. Off by default — doubles run time when on.">
            <input
              type="checkbox"
              checked={mobile}
              disabled={running}
              onChange={(event) => setMobile(event.target.checked)}
            />
            +mobile
          </label>
        </div>
        <button className="primary" onClick={startRun} disabled={running}>
          {running ? "Running…" : "Run probe"}
        </button>
      </div>

      {interactive && (
        <div className="interactive-hint">
          <span>
            Interactive prompts in-browser for unack'd surfaces. <strong>{ackCount}</strong> ack'd —
            {ackCount === 0 ? " all will prompt." : " those won't re-prompt unless you reset."}
          </span>
          <button
            className="ghost"
            onClick={resetAcks}
            disabled={resetting || running || ackCount === 0}
          >
            {resetting ? "Resetting…" : "Reset acks"}
          </button>
        </div>
      )}

      {running && (
        <div className="run-banner" style={{ margin: "8px 24px 0", borderRadius: 8 }}>
          <div className="spinner" />
          <span>Probe running… {logs[logs.length - 1] ?? ""}</span>
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={() => setShowLogs((value) => !value)}>
            {showLogs ? "hide log" : "show log"}
          </button>
        </div>
      )}
      {showLogs && logs.length > 0 && (
        <div className="run-log" style={{ margin: "0 24px" }}>
          {logs.join("\n")}
        </div>
      )}

      <div className="shell-grid">
        <SidebarNav
          state={state}
          active={section}
          scenarioCount={scenarioCount}
          unackedSurfaces={unackedSurfaces}
          onSelect={setSection}
        />
        <div className="section-host">
          <div className="section-inner">
            {section === "findings" && <FindingsSection state={state} onChange={reload} />}
            {section === "guidance" && <GuidanceSection state={state} onChange={reload} />}
            {section === "scenarios" && (
              <ScenariosSection onCountChange={setScenarioCount} />
            )}
            {section === "surfaces" && <SurfacesSection state={state} onChange={reload} />}
            {section === "graph" && <GraphSection state={state} />}
          </div>
        </div>
      </div>
    </>
  );
}
