import type { UiState } from "../types";
import CostBadge from "./CostBadge";

export type SectionKey = "findings" | "guidance" | "scenarios" | "surfaces" | "graph";

interface Props {
  state: UiState;
  active: SectionKey;
  scenarioCount: number;
  unackedSurfaces: number;
  onSelect: (key: SectionKey) => void;
}

interface Item {
  key: SectionKey;
  label: string;
  badge?: number;
  hint?: string;
}

export default function SidebarNav({ state, active, scenarioCount, unackedSurfaces, onSelect }: Props): JSX.Element {
  const findings = state.latestRun?.findings.length ?? 0;
  const noteCount = (state.deck.global_guidance?.length ?? 0) + state.slides.reduce(
    (acc, slide) => acc + slide.speaker_notes.length + slide.special_checks.length,
    0,
  );

  const items: Item[] = [
    { key: "findings", label: "Findings", badge: findings, hint: "latest run" },
    { key: "guidance", label: "Guidance", badge: noteCount, hint: "what the agent reads" },
    { key: "scenarios", label: "Scenarios", badge: scenarioCount, hint: ".md plans" },
    { key: "surfaces", label: "Surfaces", badge: unackedSurfaces, hint: "tracked elements" },
    { key: "graph", label: "Graph", hint: "recipe transitions" },
  ];

  return (
    <nav className="sidebar-nav">
      <div className="group-label">workspace</div>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          className={`nav-item ${active === item.key ? "active" : ""}`}
          onClick={() => onSelect(item.key)}
          title={item.hint}
        >
          {item.label}
          {typeof item.badge === "number" && item.badge > 0 && (
            <span className="badge">{item.badge}</span>
          )}
        </button>
      ))}

      <CostBadge />
      <div className="meta-block">
        <span className="label">deck</span>
        <span className="value">{state.config.deckId}</span>
        <span className="label">target</span>
        <span className="value">{state.target}</span>
        {state.latestRun && (
          <>
            <span className="label">last run</span>
            <span className="value">{state.latestRun.runId.slice(0, 8)}…</span>
          </>
        )}
      </div>
    </nav>
  );
}
