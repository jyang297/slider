import { useState } from "react";

import { patchSlide } from "../../api";
import type { SlideDefinition, UiState } from "../../types";

interface Props {
  state: UiState;
  onChange: () => Promise<void> | void;
}

interface ListEditorProps {
  label: string;
  values: string[];
  onSave: (next: string[]) => Promise<void>;
}

function ListEditor({ label, values, onSave }: ListEditorProps): JSX.Element {
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  async function add(): Promise<void> {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setSaving(true);
    await onSave([...values, trimmed]);
    setDraft("");
    setSaving(false);
  }

  async function remove(index: number): Promise<void> {
    setSaving(true);
    await onSave(values.filter((_, i) => i !== index));
    setSaving(false);
  }

  return (
    <div>
      <div className="section-title">{label}</div>
      {values.length === 0 ? (
        <div className="empty">none yet</div>
      ) : (
        <div className="notes-list">
          {values.map((entry, idx) => (
            <div className="note" key={`${idx}-${entry}`}>
              <span>{entry}</span>
              <button onClick={() => remove(idx)} disabled={saving}>
                remove
              </button>
            </div>
          ))}
        </div>
      )}
      <textarea
        rows={2}
        placeholder={`Add a ${label.toLowerCase().replace(/s$/, "")}…`}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className="row" style={{ justifyContent: "flex-end", marginTop: 6 }}>
        <button className="primary" onClick={add} disabled={saving || !draft.trim()}>
          Add
        </button>
      </div>
    </div>
  );
}

export default function NotesTab({ state, onChange }: Props): JSX.Element {
  const [activeSlideId, setActiveSlideId] = useState<string>(state.slides[0]?.slide_id ?? "");
  const slide: SlideDefinition | undefined = state.slides.find((entry) => entry.slide_id === activeSlideId);

  async function update(field: "speaker_notes" | "special_checks", values: string[]): Promise<void> {
    if (!slide) return;
    await patchSlide(slide.slide_id, { [field]: values });
    await onChange();
  }

  return (
    <div>
      <div className="section-title">Slide</div>
      <select
        value={activeSlideId}
        onChange={(event) => setActiveSlideId(event.target.value)}
        style={{
          background: "var(--panel)",
          color: "var(--text)",
          border: "1px solid var(--border)",
          borderRadius: 6,
          padding: 6,
          marginBottom: 8,
        }}
      >
        {state.slides.map((entry) => (
          <option key={entry.slide_id} value={entry.slide_id}>
            {entry.slide_id} — {entry.title}
          </option>
        ))}
      </select>

      {slide && (
        <>
          <div className="section-title">Surface type</div>
          <div className="empty" style={{ fontStyle: "normal", color: "var(--text)" }}>
            <code>{slide.surface_type}</code> at <code>{slide.route_pattern}</code>
          </div>

          <ListEditor
            label="Speaker notes"
            values={slide.speaker_notes}
            onSave={(next) => update("speaker_notes", next)}
          />
          <ListEditor
            label="Special checks"
            values={slide.special_checks}
            onSave={(next) => update("special_checks", next)}
          />
        </>
      )}

      <div className="section-title">Deck-level guidance</div>
      {state.deck.global_guidance.length === 0 ? (
        <div className="empty">none</div>
      ) : (
        <div className="notes-list">
          {state.deck.global_guidance.map((entry, idx) => (
            <div className="note" key={idx}>
              <span>{entry}</span>
            </div>
          ))}
        </div>
      )}
      <div className="empty" style={{ marginTop: 6 }}>
        Edit deck-level guidance directly in <code>decks/{state.deck.deck_id}/deck.json</code>.
      </div>
    </div>
  );
}
