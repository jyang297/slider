import { useState } from "react";

import { postJudge } from "../api";
import type { JudgeApiResponse, UiState } from "../types";

interface Props {
  state: UiState;
}

const SUGGESTIONS = [
  "is this UI complete and ready to ship?",
  "does this page meet the design intent in the deck guidance?",
  "what's the most concerning visual issue on this page?",
];

export default function JudgePanel({ state }: Props): JSX.Element | null {
  const [query, setQuery] = useState("");
  const [running, setRunning] = useState(false);
  const [response, setResponse] = useState<JudgeApiResponse | null>(null);

  const noRun = !state.latestRun;

  async function ask(text: string): Promise<void> {
    if (!text.trim() || running) return;
    setRunning(true);
    setResponse(null);
    try {
      const result = await postJudge(text.trim());
      setResponse(result);
    } catch (error) {
      setResponse({
        logs: [],
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="judge-panel">
      <div className="judge-head">
        <span className="judge-label">manual VLM judgement</span>
        <span className="judge-sub">
          one-shot model call against the latest run's screenshots + your guidance — proves the
          model is reading what you wrote
        </span>
      </div>

      {noRun && (
        <p className="empty">Run a probe first — judge needs captured screenshots to look at.</p>
      )}

      <div className="judge-input-row">
        <textarea
          rows={2}
          placeholder="Ask the model anything about the latest run…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          disabled={running || noRun}
        />
        <button
          className="primary"
          onClick={() => ask(query)}
          disabled={running || noRun || !query.trim()}
        >
          {running ? "Asking…" : "Ask"}
        </button>
      </div>

      <div className="judge-suggestions">
        <span style={{ fontSize: 11, color: "var(--muted)" }}>quick prompts:</span>
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            className="ghost"
            disabled={running || noRun}
            onClick={() => {
              setQuery(s);
              void ask(s);
            }}
            style={{ fontSize: 11, padding: "2px 8px" }}
          >
            {s}
          </button>
        ))}
      </div>

      {response && <ResponseView response={response} />}
    </div>
  );
}

function ResponseView({ response }: { response: JudgeApiResponse }): JSX.Element {
  if (response.error) {
    return (
      <div className="judge-result error">
        <strong>error:</strong> {response.error}
        {response.logs.length > 0 && (
          <pre style={{ marginTop: 8, fontSize: 11, color: "var(--muted)", whiteSpace: "pre-wrap" }}>
            {response.logs.join("")}
          </pre>
        )}
      </div>
    );
  }
  if (!response.result) {
    return <div className="judge-result empty-result">(no result returned)</div>;
  }
  const r = response.result;
  const j = r.judgement;
  return (
    <div className="judge-result">
      <div className="judge-result-meta">
        <span>{r.model}</span>
        <span>·</span>
        <span>{r.guidance_used.length} guidance entries used</span>
        {r.usage && (
          <>
            <span>·</span>
            <span>tokens: {r.usage.input_tokens} in / {r.usage.output_tokens} out</span>
          </>
        )}
      </div>

      {!j ? (
        <p className="empty">model did not return a parseable judgement</p>
      ) : (
        <>
          <div className="judge-result-headline">
            <span
              className="severity"
              style={{ fontSize: 10 }}
              data-hit={j.hit ? "yes" : "no"}
            >
              {j.hit ? "issue" : "looks ok"}
            </span>
            <strong style={{ fontSize: 13 }}>severity {j.severity} · confidence {j.confidence.toFixed(2)}</strong>
          </div>
          <p style={{ margin: "10px 0 6px", fontSize: 13, lineHeight: 1.55 }}>{j.finding}</p>
          <details style={{ marginTop: 6 }}>
            <summary style={{ cursor: "pointer", fontSize: 11, color: "var(--muted)" }}>
              what the model saw
            </summary>
            <div style={{ marginTop: 8, fontSize: 12, color: "var(--muted)", lineHeight: 1.5 }}>
              <p style={{ margin: "0 0 4px" }}><strong>visual:</strong> {j.visual_observation}</p>
              <p style={{ margin: "0 0 4px" }}><strong>interaction:</strong> {j.interaction_observation}</p>
              <p style={{ margin: "0 0 4px" }}><strong>state:</strong> {j.state_observation}</p>
              {r.guidance_used.length > 0 && (
                <details style={{ marginTop: 8 }}>
                  <summary style={{ cursor: "pointer", color: "var(--good)" }}>
                    guidance the model received ({r.guidance_used.length})
                  </summary>
                  <ul style={{ marginTop: 4, paddingLeft: 18 }}>
                    {r.guidance_used.map((g, idx) => (
                      <li key={idx}>
                        <code style={{ fontSize: 10 }}>[{g.source}]</code> {g.value}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </details>
          {j.followups.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                suggested follow-ups
              </div>
              <ul style={{ marginTop: 4, paddingLeft: 18, fontSize: 12 }}>
                {j.followups.map((f, idx) => (
                  <li key={idx}>{f}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
