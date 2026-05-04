import { useCallback, useState } from "react";

import { addSlide, deleteSlide, patchSlide } from "../../api";
import type { SlideDefinition, UiState } from "../../types";
import SlideTreePicker from "../SlideTreePicker";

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
  const [showAdd, setShowAdd] = useState(false);
  const [draftId, setDraftId] = useState("");
  const [draftRoute, setDraftRoute] = useState("");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftKind, setDraftKind] = useState<"page" | "modal" | "panel">("page");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  async function handleAdd(): Promise<void> {
    const slideId = draftId.trim();
    const routePattern = draftRoute.trim();
    if (!slideId || !routePattern || adding) return;
    setAdding(true);
    setAddError(null);
    try {
      await addSlide({
        slide_id: slideId,
        route_pattern: routePattern,
        title: draftTitle.trim() || undefined,
        surface_type: draftKind,
      });
      await onChange();
      setActiveSlideId(slideId);
      setShowAdd(false);
      setDraftId("");
      setDraftRoute("");
      setDraftTitle("");
      setDraftKind("page");
    } catch (error) {
      setAddError(error instanceof Error ? error.message : String(error));
    } finally {
      setAdding(false);
    }
  }

  async function handleDeleteSlide(): Promise<void> {
    if (!slide || adding) return;
    if (!window.confirm(`Delete slide "${slide.slide_id}"? Notes will be lost.`)) return;
    setAdding(true);
    try {
      await deleteSlide(slide.slide_id);
      await onChange();
      const next = state.slides.find((entry) => entry.slide_id !== slide.slide_id);
      if (next) setActiveSlideId(next.slide_id);
    } catch (error) {
      setAddError(error instanceof Error ? error.message : String(error));
    } finally {
      setAdding(false);
    }
  }

  async function update(field: "speaker_notes" | "special_checks", values: string[]): Promise<void> {
    if (!slide) return;
    await patchSlide(slide.slide_id, { [field]: values });
    await onChange();
  }

  const notesCount = useCallback(
    (slideId: string) => {
      const target = state.slides.find((entry) => entry.slide_id === slideId);
      if (!target) return 0;
      return target.speaker_notes.length + target.special_checks.length;
    },
    [state.slides],
  );

  return (
    <div>
      <div className="row between" style={{ marginBottom: 6 }}>
        <div className="section-title" style={{ margin: 0 }}>Slides ({state.slides.length})</div>
        <div style={{ display: "flex", gap: 6 }}>
          {slide && (
            <button className="ghost" onClick={handleDeleteSlide} disabled={adding}>
              Delete slide
            </button>
          )}
          <button onClick={() => { setShowAdd((v) => !v); setAddError(null); }}>
            {showAdd ? "Cancel" : "+ Add slide"}
          </button>
        </div>
      </div>
      {showAdd && (
        <div style={{ padding: 12, marginBottom: 12, background: "var(--panel-2)", border: "1px solid var(--border)", borderRadius: 8 }}>
          <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 8 }}>
            new slide
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ fontSize: 12 }}>
              <span style={{ display: "block", color: "var(--muted)", marginBottom: 2 }}>slide_id</span>
              <input
                type="text"
                value={draftId}
                onChange={(event) => setDraftId(event.target.value)}
                placeholder="e.g. posts-list"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <span style={{ display: "block", color: "var(--muted)", marginBottom: 2 }}>route_pattern</span>
              <input
                type="text"
                value={draftRoute}
                onChange={(event) => setDraftRoute(event.target.value)}
                placeholder="e.g. /posts"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <span style={{ display: "block", color: "var(--muted)", marginBottom: 2 }}>title (optional)</span>
              <input
                type="text"
                value={draftTitle}
                onChange={(event) => setDraftTitle(event.target.value)}
                placeholder="display name"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <span style={{ display: "block", color: "var(--muted)", marginBottom: 2 }}>kind</span>
              <select
                value={draftKind}
                onChange={(event) => setDraftKind(event.target.value as "page" | "modal" | "panel")}
                style={{
                  background: "var(--panel)",
                  color: "var(--text)",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  padding: 6,
                  width: "100%",
                }}
              >
                <option value="page">page</option>
                <option value="modal">modal</option>
                <option value="panel">panel</option>
              </select>
            </label>
          </div>
          {addError && <div className="error-banner" style={{ marginTop: 8, marginBottom: 0 }}>{addError}</div>}
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
            <button
              className="primary"
              onClick={handleAdd}
              disabled={adding || !draftId.trim() || !draftRoute.trim()}
            >
              {adding ? "Adding…" : "Add slide"}
            </button>
          </div>
        </div>
      )}
      <SlideTreePicker
        slides={state.slides}
        selected={activeSlideId}
        onSelect={setActiveSlideId}
        notesCount={notesCount}
      />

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
