import { useState } from "react";

import type { UiState } from "../types";

interface Props {
  run: NonNullable<UiState["latestRun"]>;
}

export default function ReportPanel({ run }: Props): JSX.Element {
  const [open, setOpen] = useState(true);
  return (
    <div>
      <div className="run-bar">
        <span style={{ fontWeight: 700 }}>Latest run</span>
        <span className="meta" style={{ color: "var(--muted)" }}>
          {run.runId} · {run.findings.length} finding{run.findings.length === 1 ? "" : "s"}
        </span>
        <span style={{ flex: 1 }} />
        <button onClick={() => setOpen((value) => !value)}>{open ? "Hide" : "Show"} report</button>
      </div>
      {open && <div className="report-panel">{run.reportMd}</div>}
    </div>
  );
}
