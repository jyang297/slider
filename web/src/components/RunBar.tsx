import { useCallback, useState } from "react";

import { streamRun } from "../api";

interface Props {
  onDone: () => Promise<void> | void;
}

export default function RunBar({ onDone }: Props): JSX.Element {
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const [headed, setHeaded] = useState(false);
  const [interactive, setInteractive] = useState(false);

  const start = useCallback(() => {
    if (running) return;
    setRunning(true);
    setLogs([]);
    setShowLogs(true);
    streamRun(
      async (event) => {
        if (event.type === "log") {
          setLogs((prev) => [...prev, event.line ?? ""]);
        } else if (event.type === "done") {
          setRunning(false);
          if (event.error) {
            setLogs((prev) => [...prev, `[error] ${event.error}`]);
          }
          await onDone();
        }
      },
      { headed: headed || interactive, interactive },
    );
  }, [running, onDone, headed, interactive]);

  return (
    <>
      <label
        style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--muted)" }}
      >
        <input
          type="checkbox"
          checked={headed}
          disabled={interactive}
          onChange={(event) => setHeaded(event.target.checked)}
        />
        Headed
      </label>
      <label
        style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--muted)" }}
        title="Show the browser AND prompt in-page for new surfaces during the journey"
      >
        <input
          type="checkbox"
          checked={interactive}
          onChange={(event) => setInteractive(event.target.checked)}
        />
        Interactive
      </label>
      <button className="primary" onClick={start} disabled={running}>
        {running ? "Running…" : "Run probe"}
      </button>
      {logs.length > 0 && (
        <button onClick={() => setShowLogs((value) => !value)}>
          {showLogs ? "Hide logs" : "Show logs"}
        </button>
      )}
      {showLogs && logs.length > 0 && (
        <div
          style={{
            position: "absolute",
            top: 44,
            right: 16,
            width: 480,
            maxHeight: 280,
            overflow: "auto",
            background: "#0b1018",
            border: "1px solid var(--border)",
            borderRadius: 6,
            padding: "8px 12px",
            fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
            fontSize: 11,
            color: "var(--muted)",
            zIndex: 10,
            whiteSpace: "pre-wrap",
          }}
        >
          {logs.join("\n")}
        </div>
      )}
    </>
  );
}
