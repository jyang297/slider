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

  async function toggle(name: string): Promise<void> {
    if (busy) return;
    setBusy(true);
    const next = new Set(acked);
    if (next.has(name)) {
      next.delete(name);
    } else {
      next.add(name);
    }
    await putKnownSurfaces([...next]);
    await onChange();
    setBusy(false);
  }

  async function ackAll(): Promise<void> {
    if (busy) return;
    setBusy(true);
    await putKnownSurfaces(surfaces.map((entry) => entry.name));
    await onChange();
    setBusy(false);
  }

  const newCount = surfaces.filter((entry) => !acked.has(entry.name)).length;

  return (
    <div>
      <div className="row between" style={{ marginBottom: 8 }}>
        <div className="section-title" style={{ margin: 0 }}>
          Surfaces ({surfaces.length})
        </div>
        {newCount > 0 && (
          <button onClick={ackAll} disabled={busy}>
            ack all ({newCount} new)
          </button>
        )}
      </div>

      {surfaces.length === 0 && <div className="empty">no surfaces declared</div>}
      {surfaces.map((surface) => (
        <div className="surface-row" key={`${surface.kind}-${surface.name}`}>
          <div>
            <div className="row" style={{ marginBottom: 0 }}>
              <span className={`tag ${surface.kind}`}>{surface.kind}</span>
              <span className="name">{surface.name}</span>
            </div>
            {surface.selectors.length > 0 && (
              <div className="selectors">{surface.selectors[0]}</div>
            )}
            <div className={`ack ${acked.has(surface.name) ? "acked" : ""}`}>
              {acked.has(surface.name) ? "✓ acknowledged" : "🆕 new"}
            </div>
          </div>
          <div className="actions">
            <button onClick={() => toggle(surface.name)} disabled={busy}>
              {acked.has(surface.name) ? "un-ack" : "ack"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
