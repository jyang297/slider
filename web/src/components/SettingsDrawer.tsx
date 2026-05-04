import GraphTab from "./tabs/GraphTab";
import NotesTab from "./tabs/NotesTab";
import SurfacesTab from "./tabs/SurfacesTab";
import AnnotateTab from "./tabs/AnnotateTab";
import type { UiState } from "../types";

interface Props {
  state: UiState;
  onChange: () => Promise<void> | void;
}

export default function SettingsDrawer({ state, onChange }: Props): JSX.Element {
  return (
    <div className="settings-drawer">
      <h3>Slide notes</h3>
      <section>
        <NotesTab state={state} onChange={onChange} />
      </section>

      <h3>Surfaces (recipe-tracked)</h3>
      <section>
        <SurfacesTab state={state} onChange={onChange} />
      </section>

      <h3>Annotate gallery</h3>
      <section>
        <AnnotateTab state={state} onChange={onChange} />
      </section>

      <h3>Recipe flow graph</h3>
      <section>
        <GraphTab state={state} />
      </section>
    </div>
  );
}
