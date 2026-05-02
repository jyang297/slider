import { useState } from "react";

import AnnotateTab from "./tabs/AnnotateTab";
import GraphTab from "./tabs/GraphTab";
import NotesTab from "./tabs/NotesTab";
import ReportPanel from "./ReportPanel";
import SurfacesTab from "./tabs/SurfacesTab";
import type { UiState } from "../types";

type TabKey = "notes" | "surfaces" | "annotate" | "graph";

interface Props {
  state: UiState;
  onChange: () => Promise<void> | void;
}

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "notes", label: "Notes" },
  { key: "surfaces", label: "Surfaces" },
  { key: "annotate", label: "Annotate" },
  { key: "graph", label: "Graph" },
];

export default function Sidebar({ state, onChange }: Props): JSX.Element {
  const [tab, setTab] = useState<TabKey>("notes");

  return (
    <div className="sidebar">
      <div className="tabs">
        {TABS.map((entry) => (
          <button
            key={entry.key}
            type="button"
            className={tab === entry.key ? "active" : ""}
            onClick={() => setTab(entry.key)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <div className="tab-body">
        {tab === "notes" && <NotesTab state={state} onChange={onChange} />}
        {tab === "surfaces" && <SurfacesTab state={state} onChange={onChange} />}
        {tab === "annotate" && <AnnotateTab state={state} onChange={onChange} />}
        {tab === "graph" && <GraphTab state={state} />}
      </div>
      {state.latestRun && <ReportPanel run={state.latestRun} />}
    </div>
  );
}
