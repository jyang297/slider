import { useState } from "react";

import { patchSlide } from "../api";
import type { Finding, SlideDefinition, UiState } from "../types";

interface Props {
  finding: Finding;
  state: UiState;
  defaultOpen: boolean;
  onChange: () => Promise<void> | void;
}

function screenshotUrl(runDir: string, evidencePath: string): string | null {
  const parts = evidencePath.split("/");
  const filename = parts[parts.length - 1];
  if (!filename.toLowerCase().endsWith(".png")) return null;
  return `/api/runs/${encodeURIComponent(runDir)}/screenshots/${encodeURIComponent(filename)}`;
}

function activeSlide(state: UiState): SlideDefinition | null {
  if (state.slides.length === 1) return state.slides[0];
  try {
    const url = new URL(state.target);
    const route = url.protocol === "file:" ? `/${url.pathname.split("/").pop() ?? ""}` : url.pathname || "/";
    const exact = state.slides.find((slide) => slide.route_pattern === route);
    if (exact) return exact;
  } catch {
    // ignore
  }
  return state.slides[0] ?? null;
}

export default function FindingCard({ finding, state, defaultOpen, onChange }: Props): JSX.Element {
  const [open, setOpen] = useState(defaultOpen);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const slide = activeSlide(state);
  const runDir = state.latestRun?.runDir ?? null;
  const screenshot = runDir && finding.evidence_refs.length > 0
    ? screenshotUrl(runDir, finding.evidence_refs[0])
    : null;

  async function addNote(): Promise<void> {
    const trimmed = draft.trim();
    if (!trimmed || !slide || busy) return;
    setBusy(true);
    await patchSlide(slide.slide_id, {
      speaker_notes: [...slide.speaker_notes, `${finding.title}: ${trimmed}`],
    });
    setDraft("");
    setBusy(false);
    await onChange();
  }

  async function removeNote(index: number): Promise<void> {
    if (!slide || busy) return;
    setBusy(true);
    await patchSlide(slide.slide_id, {
      speaker_notes: slide.speaker_notes.filter((_, i) => i !== index),
    });
    setBusy(false);
    await onChange();
  }

  return (
    <div className={`finding ${dismissed ? "dismissed" : ""}`}>
      <button
        type="button"
        className="finding-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className={`severity ${finding.severity}`}>{finding.severity}</span>
        <span className="finding-title">{finding.title}</span>
        <span className="chevron">{open ? "▾" : "▸"}</span>
      </button>

      {open && (
        <>
          {screenshot && (
            <div className="finding-screenshot">
              <img src={screenshot} alt={finding.title} />
            </div>
          )}
          <div className="finding-body">
            <p>{finding.finding}</p>
            <details>
              <summary>more detail</summary>
              <div>
                <p style={{ margin: "0 0 4px" }}><strong>Visual:</strong> {finding.visual_observation}</p>
                <p style={{ margin: "0 0 4px" }}><strong>Interaction:</strong> {finding.interaction_observation}</p>
                <p style={{ margin: "0 0 4px" }}><strong>State:</strong> {finding.state_observation}</p>
                <p style={{ margin: "8px 0 0", fontSize: 11, color: "var(--muted)" }}>
                  root_cause: {finding.likely_root_cause} · confidence: {finding.confidence.toFixed(2)}
                  {slide && <> · slide: {slide.slide_id}</>}
                </p>
                {finding.deck_context.length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    <strong>Deck context:</strong>
                    <ul style={{ marginTop: 2, paddingLeft: 18 }}>
                      {finding.deck_context.map((entry, idx) => (
                        <li key={idx}>{entry}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </details>
          </div>
          {finding.suggested_followup.length > 0 && (
            <div className="finding-fix">
              <div className="label">Suggested fix</div>
              <ul>
                {finding.suggested_followup.map((entry, idx) => (
                  <li key={idx}>{entry}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="finding-actions-wrap">
            {slide && slide.speaker_notes.length > 0 && (
              <div className="existing-notes">
                <div className="label">
                  Existing guidance · slide <code>{slide.slide_id}</code> · {slide.speaker_notes.length}
                </div>
                <ul>
                  {slide.speaker_notes.map((note, idx) => (
                    <li key={`${idx}-${note}`}>
                      <span>{note}</span>
                      <button
                        className="ghost"
                        onClick={() => removeNote(idx)}
                        disabled={busy || dismissed}
                        title="remove this note"
                        aria-label="remove note"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {slide && slide.speaker_notes.length === 0 && (
              <div className="empty-notes">
                No existing guidance on slide <code>{slide.slide_id}</code> yet.
              </div>
            )}
            <div className="finding-actions">
              <textarea
                rows={2}
                placeholder={
                  slide
                    ? `Add a sentence (will save as "${finding.title}: <your text>" to slide '${slide.slide_id}')`
                    : "no editable slide for this run"
                }
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                disabled={!slide || busy || dismissed}
              />
              <div className="button-stack">
                <button
                  className="primary"
                  onClick={addNote}
                  disabled={!slide || busy || dismissed || !draft.trim()}
                >
                  {busy ? "Saving…" : "Add note"}
                </button>
                <button
                  className="ghost"
                  onClick={() => setDismissed((value) => !value)}
                  title="Dismiss visually for this session (not persisted)"
                >
                  {dismissed ? "Restore" : "Mark fixed"}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
