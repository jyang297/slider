import { useMemo, useState } from "react";

import { putKnownSurfaces } from "../../api";
import type { SlideDefinition, UiState } from "../../types";

interface SlideRow {
  id: string;
  kind: string;
  title: string;
  routePattern: string | null;
  noteCount: number;
  origin: "deck" | "recipe";
}

function collectSlides(state: UiState): SlideRow[] {
  const rows: SlideRow[] = [];
  const seen = new Set<string>();
  for (const slide of state.slides as SlideDefinition[]) {
    rows.push({
      id: slide.slide_id,
      kind: slide.surface_type || "page",
      title: slide.title || slide.slide_id,
      routePattern: slide.route_pattern || null,
      noteCount: slide.speaker_notes.length + slide.special_checks.length,
      origin: "deck",
    });
    seen.add(slide.slide_id);
    seen.add(slide.surface_id);
  }
  for (const modal of state.recipe.tracked_modals) {
    if (seen.has(modal.name)) continue;
    rows.push({
      id: modal.name,
      kind: "modal",
      title: modal.name,
      routePattern: null,
      noteCount: 0,
      origin: "recipe",
    });
    seen.add(modal.name);
  }
  return rows.sort((a, b) => {
    if (a.kind !== b.kind) {
      const order: Record<string, number> = { page: 0, panel: 1, modal: 2 };
      return (order[a.kind] ?? 99) - (order[b.kind] ?? 99);
    }
    return a.id.localeCompare(b.id);
  });
}

interface Props {
  state: UiState;
  onChange: () => Promise<void> | void;
}

export default function SlidesTab({ state, onChange }: Props): JSX.Element {
  const slides = useMemo(() => collectSlides(state), [state]);
  const acked = useMemo(() => new Set(state.knownSurfaces), [state.knownSurfaces]);
  const [busy, setBusy] = useState(false);

  async function setAck(id: string, ack: boolean): Promise<void> {
    if (busy) return;
    setBusy(true);
    const next = new Set(acked);
    if (ack) next.add(id);
    else next.delete(id);
    await putKnownSurfaces([...next]);
    await onChange();
    setBusy(false);
  }

  if (slides.length === 0) {
    return (
      <p className="empty">
        No slides yet. <code>slider init</code> creates one page slide; modal slides appear here as
        you declare them in the recipe (or after interactive runs auto-detect them).
      </p>
    );
  }

  const totalUnacked = slides.filter((slide) => !acked.has(slide.id)).length;
  const totalAcked = slides.length - totalUnacked;

  return (
    <div>
      <div className="row" style={{ alignItems: "center", marginBottom: 14, gap: 8 }}>
        <span className="tag">{totalUnacked} unacked</span>
        <span className="tag" style={{ opacity: 0.6 }}>{totalAcked} acked</span>
      </div>
      <div style={{ background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
        {slides.map((slide, idx) => {
          const isAcked = acked.has(slide.id);
          return (
            <div
              key={slide.id}
              style={{
                display: "grid",
                gridTemplateColumns: "auto 1fr auto",
                gap: 12,
                alignItems: "center",
                padding: "10px 14px",
                borderBottom: idx === slides.length - 1 ? "none" : "1px solid var(--border)",
                background: isAcked ? "transparent" : "rgba(78, 161, 255, 0.04)",
                opacity: isAcked ? 0.65 : 1,
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  color: "var(--muted)",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  minWidth: 48,
                }}
              >
                {slide.kind}
              </span>
              <div>
                <div style={{ fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace', fontSize: 13 }}>
                  {slide.title}
                </div>
                <div style={{ fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace', fontSize: 11, color: "var(--muted)" }}>
                  {slide.id}
                  {slide.routePattern ? ` · ${slide.routePattern}` : ""}
                  {slide.noteCount > 0 ? ` · ${slide.noteCount} note${slide.noteCount === 1 ? "" : "s"}` : ""}
                  {slide.origin === "recipe" ? " · from recipe" : ""}
                </div>
              </div>
              <button onClick={() => setAck(slide.id, !isAcked)} disabled={busy} style={{ fontSize: 11, padding: "2px 10px" }}>
                {isAcked ? "un-ack" : "ack"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
