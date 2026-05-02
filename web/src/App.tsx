import { useCallback, useEffect, useState } from "react";

import { fetchState } from "./api";
import LiveFrame from "./components/LiveFrame";
import RunBar from "./components/RunBar";
import Sidebar from "./components/Sidebar";
import type { UiState } from "./types";

export default function App(): JSX.Element {
  const [state, setState] = useState<UiState | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  if (error) {
    return (
      <div style={{ padding: 24 }}>
        <h2>uiprobe ui</h2>
        <p style={{ color: "var(--danger)" }}>Failed to load state: {error}</p>
        <p style={{ color: "var(--muted)", fontSize: 13 }}>
          Make sure <code>uiprobe.config.json</code> at your repo root has <code>deck</code> set,
          and that the deck and recipe directories exist.
        </p>
      </div>
    );
  }

  if (!state) {
    return (
      <div style={{ padding: 24, color: "var(--muted)" }}>Loading…</div>
    );
  }

  return (
    <div className="app">
      <div className="topbar">
        <span className="title">uiprobe</span>
        <span className="meta">
          deck: <strong>{state.config.deckId}</strong> · recipe:{" "}
          <strong>{state.config.recipeId}</strong> · target:{" "}
          <code>{state.target}</code>
        </span>
        <span className="spacer" />
        <RunBar onDone={reload} />
      </div>
      <LiveFrame target={state.target} />
      <Sidebar state={state} onChange={reload} />
    </div>
  );
}
