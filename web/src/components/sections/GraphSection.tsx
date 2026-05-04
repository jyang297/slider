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
        Recipe-derived flow: surfaces are nodes; edges are journey-step transitions. Red rings on
        nodes with at least one expected-but-failed signal.
      </p>
      <GraphTab state={state} />
    </div>
  );
}
