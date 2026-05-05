import GraphTab from "../tabs/GraphTab";
import type { UiState } from "../../types";

interface Props {
  state: UiState;
}

export default function GraphSection({ state }: Props): JSX.Element {
  return (
    <div>
      <h1 className="section-title">Graph</h1>
      <p className="section-sub">
        Slide map. Nodes are slides (pages, modals, panels). Edges show which modals each page
        can reach. Sub-element bboxes don't appear here — Slides view lists them, but the graph
        operates at interface granularity.
      </p>
      <GraphTab state={state} />
    </div>
  );
}
