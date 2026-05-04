import SurfacesTab from "../tabs/SurfacesTab";
import type { UiState } from "../../types";

interface Props {
  state: UiState;
  onChange: () => Promise<void> | void;
}

export default function SurfacesSection({ state, onChange }: Props): JSX.Element {
  return (
    <div>
      <h1 className="section-title">Surfaces</h1>
      <p className="section-sub">
        Every named element the recipe + scanner know about. Acknowledge a surface to silence the{" "}
        new-surface prompt; un-ack one to bring it back next interactive run.
      </p>
      <SurfacesTab state={state} onChange={onChange} />
    </div>
  );
}
