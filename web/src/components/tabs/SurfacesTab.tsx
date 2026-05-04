import { useMemo, useState } from "react";

import { putKnownSurfaces } from "../../api";
import type { Recipe, UiState } from "../../types";

type SurfaceKind = "modal" | "bbox" | "focus";

interface Surface {
  name: string;
  kind: SurfaceKind;
  selectors: string[];
}

function collectSurfaces(recipe: Recipe): Surface[] {
  const list: Surface[] = [];
  for (const modal of recipe.tracked_modals) {
    list.push({
      name: modal.name,
      kind: "modal",
      selectors: recipe.selectors[modal.selector] ?? [],
    });
  }
  for (const bbox of recipe.tracked_bboxes) {
    list.push({
      name: bbox.name,
      kind: "bbox",
      selectors: recipe.selectors[bbox.selector] ?? [],
    });
  }
  const focusSet = new Set<string>();
  for (const check of recipe.checks) {
    for (const focus of check.focus) focusSet.add(focus);
  }
  for (const focus of focusSet) {
    list.push({ name: focus, kind: "focus", selectors: [] });
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

interface Props {
  state: UiState;
  onChange: () => Promise<void> | void;
}

export default function SurfacesTab({ state, onChange }: Props): JSX.Element {
  const surfaces = useMemo(() => collectSurfaces(state.recipe), [state.recipe]);
  const acked = useMemo(() => new Set(state.knownSurfaces), [state.knownSurfaces]);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [showAcked, setShowAcked] = useState(false);
  const [showFocus, setShowFocus] = useState(false);

  const filtered = useMemo(() => {
    const lower = filter.trim().toLowerCase();
    return surfaces.filter((surface) => {
      if (!showAcked && acked.has(surface.name)) return false;
      if (!showFocus && surface.kind === "focus") return false;
      if (lower && !surface.name.toLowerCase().includes(lower)) return false;
      return true;
    });
  }, [surfaces, acked, filter, showAcked, showFocus]);

  const grouped = useMemo(() => {
    const modals: Surface[] = [];
    const elements: Surface[] = [];
    const focus: Surface[] = [];
    for (const surface of filtered) {
      if (surface.kind === "modal") modals.push(surface);
      else if (surface.kind === "bbox") elements.push(surface);
      else focus.push(surface);
    }
    return { modals, elements, focus };
  }, [filtered]);

  async function setAck(name: string, ack: boolean): Promise<void> {
    if (busy) return;
    setBusy(true);
    const next = new Set(acked);
    if (ack) next.add(name);
    else next.delete(name);
    await putKnownSurfaces([...next]);
    await onChange();
    setBusy(false);
  }

  async function ackAll(names: string[]): Promise<void> {
    if (busy) return;
    setBusy(true);
    const next = new Set(acked);
    for (const name of names) next.add(name);
    await putKnownSurfaces([...next]);
    await onChange();
    setBusy(false);
  }

  const totalUnacked = surfaces.filter((entry) => !acked.has(entry.name) && entry.kind !== "focus").length;
  const totalAcked = surfaces.filter((entry) => acked.has(entry.name)).length;

  return (
    <div>
      <div className="row" style={{ alignItems: "center", marginBottom: 14, gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span className="tag">{totalUnacked} unacked</span>
          <span className="tag" style={{ opacity: 0.6 }}>{totalAcked} acked</span>
        </div>
        <input
          type="text"
          value={filter}
          placeholder="filter…"
          onChange={(event) => setFilter(event.target.value)}
          style={{ flex: "0 1 200px", padding: "4px 10px", fontSize: 12 }}
        />
        <label style={{ fontSize: 12, color: "var(--muted)" }}>
          <input
            type="checkbox"
            checked={showAcked}
            onChange={(event) => setShowAcked(event.target.checked)}
            style={{ marginRight: 4 }}
          />
          show acked
        </label>
        <label style={{ fontSize: 12, color: "var(--muted)" }}>
          <input
            type="checkbox"
            checked={showFocus}
            onChange={(event) => setShowFocus(event.target.checked)}
            style={{ marginRight: 4 }}
          />
          show focus areas
        </label>
        {totalUnacked > 0 && (
          <button
            onClick={() => ackAll(filtered.map((entry) => entry.name))}
            disabled={busy || filtered.length === 0}
            style={{ marginLeft: "auto" }}
          >
            ack all visible
          </button>
        )}
      </div>

      {filtered.length === 0 && (
        <p className="empty">
          {filter.trim() ? "no surfaces match the filter" : "all surfaces acknowledged 🎉"}
        </p>
      )}

      {grouped.modals.length > 0 && (
        <SurfaceGroup
          title="modals"
          surfaces={grouped.modals}
          acked={acked}
          onToggle={setAck}
          busy={busy}
        />
      )}
      {grouped.elements.length > 0 && (
        <SurfaceGroup
          title="tracked elements"
          surfaces={grouped.elements}
          acked={acked}
          onToggle={setAck}
          busy={busy}
        />
      )}
      {grouped.focus.length > 0 && (
        <SurfaceGroup
          title="focus areas"
          surfaces={grouped.focus}
          acked={acked}
          onToggle={setAck}
          busy={busy}
        />
      )}
    </div>
  );
}

interface GroupProps {
  title: string;
  surfaces: Surface[];
  acked: Set<string>;
  busy: boolean;
  onToggle: (name: string, ack: boolean) => Promise<void>;
}

function SurfaceGroup({ title, surfaces, acked, busy, onToggle }: GroupProps): JSX.Element {
  return (
    <div style={{ marginBottom: 18 }}>
      <div className="section-title" style={{ marginTop: 0, marginBottom: 6 }}>
        {title} ({surfaces.length})
      </div>
      <div style={{ background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
        {surfaces.map((surface, idx) => {
          const isAcked = acked.has(surface.name);
          return (
            <div
              key={surface.name}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto",
                gap: 8,
                padding: "8px 12px",
                borderBottom: idx === surfaces.length - 1 ? "none" : "1px solid var(--border)",
                background: isAcked ? "transparent" : "rgba(78, 161, 255, 0.04)",
                opacity: isAcked ? 0.65 : 1,
              }}
            >
              <div>
                <div style={{ fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace', fontSize: 13 }}>
                  {surface.name}
                </div>
                {surface.selectors.length > 0 && (
                  <div style={{ fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace', fontSize: 10, color: "var(--muted)" }}>
                    {surface.selectors[0]}
                  </div>
                )}
              </div>
              <button onClick={() => onToggle(surface.name, !isAcked)} disabled={busy} style={{ fontSize: 11, padding: "2px 10px" }}>
                {isAcked ? "un-ack" : "ack"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
