import { useCallback, useEffect, useMemo, useState } from "react";

import { fetchAnnotateTargets, patchSlide, putKnownSurfaces } from "../../api";
import type { AnnotateTarget, UiState } from "../../types";

interface Props {
  state: UiState;
  onChange: () => Promise<void> | void;
}

const PREVIEW_WIDTH = 360;
const PADDING = 24;

interface PreviewProps {
  target: AnnotateTarget;
}

function Preview({ target }: PreviewProps): JSX.Element {
  if (!target.screenshotUrl || !target.viewport) {
    return (
      <div
        style={{
          width: PREVIEW_WIDTH,
          height: 120,
          background: "#0b1018",
          border: "1px dashed var(--border)",
          color: "var(--muted)",
          fontSize: 12,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: 12,
          borderRadius: 6,
        }}
      >
        No screenshot yet — run probe first
      </div>
    );
  }
  if (!target.bbox) {
    // Modal or other surface without a bbox — show full screenshot scaled.
    const scale = PREVIEW_WIDTH / target.viewport.width;
    return (
      <div
        style={{
          width: PREVIEW_WIDTH,
          height: target.viewport.height * scale,
          maxHeight: 280,
          overflow: "hidden",
          background: "white",
          borderRadius: 6,
          border: "1px solid var(--border)",
        }}
      >
        <img
          src={target.screenshotUrl}
          alt={target.name}
          style={{ width: PREVIEW_WIDTH, display: "block" }}
        />
      </div>
    );
  }
  const [x, y, w, h] = target.bbox;
  const cropX = Math.max(0, x - PADDING);
  const cropY = Math.max(0, y - PADDING);
  const cropW = Math.min(target.viewport.width - cropX, w + PADDING * 2);
  const cropH = Math.min(target.viewport.height - cropY, h + PADDING * 2);
  const scale = PREVIEW_WIDTH / cropW;
  return (
    <div
      style={{
        width: PREVIEW_WIDTH,
        height: cropH * scale,
        overflow: "hidden",
        position: "relative",
        background: "white",
        borderRadius: 6,
        border: "1px solid var(--border)",
      }}
    >
      <img
        src={target.screenshotUrl}
        alt={target.name}
        style={{
          position: "absolute",
          width: target.viewport.width * scale,
          left: -cropX * scale,
          top: -cropY * scale,
          maxWidth: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: (x - cropX) * scale,
          top: (y - cropY) * scale,
          width: w * scale,
          height: h * scale,
          border: "2px solid #ffb648",
          boxShadow: "0 0 0 9999px rgba(11, 16, 24, 0.35)",
          pointerEvents: "none",
        }}
      />
    </div>
  );
}

interface CardProps {
  target: AnnotateTarget;
  onSave: (target: AnnotateTarget, note: string) => Promise<void>;
  onSkip: (target: AnnotateTarget) => Promise<void>;
}

function Card({ target, onSave, onSkip }: CardProps): JSX.Element {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSave(): Promise<void> {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setBusy(true);
    await onSave(target, trimmed);
    setBusy(false);
    setDraft("");
  }

  async function handleSkip(): Promise<void> {
    setBusy(true);
    await onSkip(target);
    setBusy(false);
  }

  return (
    <div
      style={{
        padding: 12,
        marginBottom: 12,
        background: "var(--panel-2)",
        border: "1px solid var(--border)",
        borderRadius: 8,
      }}
    >
      <div className="row" style={{ marginBottom: 8 }}>
        <span className={`tag ${target.kind}`}>{target.kind}</span>
        <span className="name" style={{ fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace' }}>
          {target.name}
        </span>
      </div>
      <Preview target={target} />
      {target.selectorHint && (
        <div
          style={{
            marginTop: 6,
            fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace',
            fontSize: 11,
            color: "var(--muted)",
          }}
        >
          {target.selectorHint}
        </div>
      )}
      {target.stepLabel && (
        <div style={{ marginTop: 4, fontSize: 11, color: "var(--muted)" }}>
          captured during: <em>{target.stepLabel}</em>
        </div>
      )}
      <textarea
        rows={2}
        placeholder="Describe what this surface is and what to watch for…"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        disabled={busy}
        style={{ marginTop: 10 }}
      />
      <div className="row" style={{ justifyContent: "flex-end", marginTop: 8, gap: 8 }}>
        <button onClick={handleSkip} disabled={busy}>
          Skip (ack)
        </button>
        <button className="primary" onClick={handleSave} disabled={busy || !draft.trim()}>
          Save note
        </button>
      </div>
    </div>
  );
}

export default function AnnotateTab({ state, onChange }: Props): JSX.Element {
  const [targets, setTargets] = useState<AnnotateTarget[] | null>(null);
  const [showAcked, setShowAcked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const next = await fetchAnnotateTargets();
      setTargets(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, state.knownSurfaces.length, state.latestRun?.runId]);

  const slideId = state.slides[0]?.slide_id ?? null;

  const visible = useMemo(() => {
    if (!targets) return null;
    return showAcked ? targets : targets.filter((target) => !target.acked);
  }, [targets, showAcked]);

  async function persistNote(target: AnnotateTarget, note: string): Promise<void> {
    if (!slideId) return;
    const slide = state.slides.find((entry) => entry.slide_id === slideId);
    if (!slide) return;
    await patchSlide(slideId, {
      speaker_notes: [...slide.speaker_notes, `${target.name}: ${note}`],
    });
    if (!state.knownSurfaces.includes(target.name)) {
      await putKnownSurfaces([...state.knownSurfaces, target.name]);
    }
    await onChange();
    await reload();
  }

  async function ackOnly(target: AnnotateTarget): Promise<void> {
    if (state.knownSurfaces.includes(target.name)) {
      await reload();
      return;
    }
    await putKnownSurfaces([...state.knownSurfaces, target.name]);
    await onChange();
    await reload();
  }

  if (error) {
    return <div className="error-banner">Failed to load annotate targets: {error}</div>;
  }
  if (!visible) {
    return <div className="empty">Loading…</div>;
  }

  const totalNew = (targets ?? []).filter((target) => !target.acked).length;
  const hasRun = Boolean(state.latestRun);

  return (
    <div>
      <div className="row between" style={{ marginBottom: 8 }}>
        <div className="section-title" style={{ margin: 0 }}>
          Annotate {totalNew > 0 ? `(${totalNew} new)` : ""}
        </div>
        <button onClick={() => setShowAcked((value) => !value)}>
          {showAcked ? "Hide acked" : "Show acked too"}
        </button>
      </div>
      {!hasRun && (
        <div className="empty" style={{ marginBottom: 12 }}>
          No probe run yet — click <strong>Run probe</strong> in the top bar so we can crop
          screenshots for each surface.
        </div>
      )}
      {visible.length === 0 ? (
        <div className="empty">
          {showAcked ? "no surfaces in this recipe" : "all surfaces acknowledged 🎉"}
        </div>
      ) : (
        visible.map((target) => (
          <Card key={target.name} target={target} onSave={persistNote} onSkip={ackOnly} />
        ))
      )}
    </div>
  );
}
