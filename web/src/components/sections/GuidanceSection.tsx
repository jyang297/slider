import NotesTab from "../tabs/NotesTab";
import type { UiState } from "../../types";

interface Props {
  state: UiState;
  onChange: () => Promise<void> | void;
}

export default function GuidanceSection({ state, onChange }: Props): JSX.Element {
  return (
    <div>
      <h1 className="section-title">Guidance</h1>
      <p className="section-sub">
        Notes the agent reads on every <code>uiprobe review</code>, <code>uiprobe ask</code>, and{" "}
        <code>uiprobe judge</code>. Pick a slide on the left, edit notes on the right.
      </p>
      <NotesTab state={state} onChange={onChange} />
    </div>
  );
}
