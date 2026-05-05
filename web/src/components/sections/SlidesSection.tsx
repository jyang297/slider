import SlidesTab from "../tabs/SlidesTab";
import type { UiState } from "../../types";

interface Props {
  state: UiState;
  onChange: () => Promise<void> | void;
}

export default function SlidesSection({ state, onChange }: Props): JSX.Element {
  return (
    <div>
      <h1 className="section-title">Slides</h1>
      <p className="section-sub">
        Each slide is one interface — a page, a modal, a panel. Acknowledge a slide to silence the
        new-slide prompt during interactive runs; un-ack to bring it back. Sub-elements
        (<code>data-uiprobe</code> tags, individual buttons, headings) are not slides and don't
        appear here.
      </p>
      <SlidesTab state={state} onChange={onChange} />
    </div>
  );
}
