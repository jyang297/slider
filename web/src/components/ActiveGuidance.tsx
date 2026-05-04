import type { SlideDefinition, UiState } from "../types";

interface Props {
  state: UiState;
}

function pickActiveSlide(state: UiState): SlideDefinition | null {
  if (state.slides.length === 1) return state.slides[0];
  try {
    const url = new URL(state.target);
    const route = url.protocol === "file:" ? `/${url.pathname.split("/").pop() ?? ""}` : url.pathname || "/";
    const exact = state.slides.find((slide) => slide.route_pattern === route);
    if (exact) return exact;
  } catch {
    // ignore parse failures
  }
  return state.slides[0] ?? null;
}

export default function ActiveGuidance({ state }: Props): JSX.Element | null {
  const slide = pickActiveSlide(state);
  const deckGuidance = state.deck.global_guidance ?? [];
  const slideNotes = slide?.speaker_notes ?? [];
  const slideChecks = slide?.special_checks ?? [];
  const total = deckGuidance.length + slideNotes.length + slideChecks.length;

  if (total === 0) {
    return (
      <div className="active-guidance empty-guidance-card">
        <div className="ag-head">
          <span className="ag-label">guidance the agent will read</span>
          <span className="ag-count">empty</span>
        </div>
        <p className="ag-empty-prose">
          Add a sentence in any finding card below ("Add note") or edit{" "}
          <code>decks/{state.config.deckId}/slides.json</code> directly. The agent reads these on
          every <code>uiprobe review</code> and <code>uiprobe ask</code>.
        </p>
      </div>
    );
  }

  return (
    <div className="active-guidance">
      <div className="ag-head">
        <span className="ag-label">guidance the agent will read</span>
        <span className="ag-count">
          {total} entr{total === 1 ? "y" : "ies"}
        </span>
      </div>
      {deckGuidance.length > 0 && (
        <div className="ag-section">
          <div className="ag-section-label">deck-wide ({deckGuidance.length})</div>
          <ul>
            {deckGuidance.map((entry, idx) => (
              <li key={`g-${idx}`}>{entry}</li>
            ))}
          </ul>
        </div>
      )}
      {slide && slideNotes.length > 0 && (
        <div className="ag-section">
          <div className="ag-section-label">
            slide <code>{slide.slide_id}</code> · speaker_notes ({slideNotes.length})
          </div>
          <ul>
            {slideNotes.map((entry, idx) => (
              <li key={`n-${idx}`}>{entry}</li>
            ))}
          </ul>
        </div>
      )}
      {slide && slideChecks.length > 0 && (
        <div className="ag-section">
          <div className="ag-section-label">
            slide <code>{slide.slide_id}</code> · special_checks ({slideChecks.length})
          </div>
          <ul>
            {slideChecks.map((entry, idx) => (
              <li key={`c-${idx}`}>{entry}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="ag-foot">
        These appear in the system prompt for VLM-judged checks AND as <code>parent_guidance</code> /{" "}
        <code>deck_context</code> for any finding. Note: with zero recipe checks, the run produces a
        placeholder "no findings" entry that doesn't reflect this guidance — author a check (or use{" "}
        <code>uiprobe ask</code>) to get model-shaped output.
      </p>
    </div>
  );
}
