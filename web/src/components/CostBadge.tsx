import { useCallback, useState } from "react";

import { fetchCost } from "../api";
import type { CostBucket, CostSummary } from "../types";

function formatUsd(value: number): string {
  if (value === 0) return "$0";
  if (value < 0.01) return `$${value.toFixed(4)}`;
  if (value < 1) return `$${value.toFixed(3)}`;
  return `$${value.toFixed(2)}`;
}

function bucketLine(window: string, bucket: CostBucket): string {
  if (bucket.count === 0) return `${window}: —`;
  return `${window}: ${formatUsd(bucket.estimated_usd)} · ${bucket.count} call${bucket.count === 1 ? "" : "s"}`;
}

export default function CostBadge(): JSX.Element {
  const [summary, setSummary] = useState<CostSummary | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openAndFetch = useCallback(async () => {
    setOpen(true);
    setLoading(true);
    setError(null);
    try {
      const next = await fetchCost();
      setSummary(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <>
      <button
        type="button"
        className="cost-badge"
        onClick={openAndFetch}
        title="Click to fetch model spend (private to you; not sent to agents calling uiprobe)."
      >
        <span className="cost-badge-label">model spend</span>
        <span className="cost-badge-value">
          {summary
            ? summary.windows.week.count === 0
              ? "click to fetch"
              : `${formatUsd(summary.windows.week.estimated_usd)} · ${summary.windows.week.count} last 7d`
            : "click to fetch"}
        </span>
      </button>

      {open && (
        <div
          className="cost-modal-backdrop"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="cost-modal" onClick={(event) => event.stopPropagation()}>
            <div className="cost-modal-head">
              <h2>Model spend</h2>
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={openAndFetch} disabled={loading}>
                  {loading ? "fetching…" : "refresh"}
                </button>
                <button className="ghost" onClick={() => setOpen(false)}>
                  Close
                </button>
              </div>
            </div>
            <p className="cost-modal-sub">
              Estimates from a static pricing table — your provider's bill is the source of truth.
              This data is private to your machine and is never written to agent stdout/stderr.
              The badge does NOT auto-refresh — click <em>refresh</em> when you want a fresh read.
            </p>

            {loading && !summary && (
              <p className="empty">fetching ~/.uiprobe/cost-log.jsonl…</p>
            )}
            {error && <div className="error-banner">{error}</div>}
            {summary && (
              <>
                <div className="cost-windows">
                  <div>{bucketLine("today", summary.windows.day)}</div>
                  <div>{bucketLine("week", summary.windows.week)}</div>
                  <div>{bucketLine("month", summary.windows.month)}</div>
                  <div>{bucketLine("all-time", summary.windows.all)}</div>
                </div>
              </>
            )}

            {summary && (
              <>
                <div className="cost-tables">
                  <CostTable title="by model" rows={summary.by_model} />
                  <CostTable title="by command" rows={summary.by_command} />
                </div>

                {summary.recent.length > 0 && (
                  <details style={{ marginTop: 14 }}>
                    <summary style={{ cursor: "pointer", fontSize: 12, color: "var(--muted)" }}>
                      recent calls (last {summary.recent.length})
                    </summary>
                    <table className="cost-recent">
                      <thead>
                        <tr>
                          <th>time</th>
                          <th>cmd</th>
                          <th>model</th>
                          <th>in/out</th>
                          <th>est.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {summary.recent.map((entry, idx) => (
                          <tr key={idx}>
                            <td>{entry.ts.slice(11, 19)}</td>
                            <td>{entry.cmd}</td>
                            <td>{entry.provider}:{entry.model}</td>
                            <td>{entry.input_tokens.toLocaleString()} / {entry.output_tokens.toLocaleString()}</td>
                            <td>{entry.estimated_usd != null ? formatUsd(entry.estimated_usd) : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                )}

                <p className="cost-log-path">
                  log: <code>{summary.log_path}</code>
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function CostTable({
  title,
  rows,
}: {
  title: string;
  rows: Array<{ key: string; bucket: CostBucket }>;
}): JSX.Element | null {
  if (rows.length === 0) return null;
  return (
    <div>
      <div className="cost-table-title">{title}</div>
      <table className="cost-table">
        <thead>
          <tr>
            <th>{title.replace("by ", "")}</th>
            <th>calls</th>
            <th>tokens (in/out)</th>
            <th>est.</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, bucket }) => (
            <tr key={key}>
              <td>{key}</td>
              <td>{bucket.count}</td>
              <td>
                {bucket.in_tokens.toLocaleString()} / {bucket.out_tokens.toLocaleString()}
              </td>
              <td>
                {formatUsd(bucket.estimated_usd)}
                {bucket.unpriced_calls > 0 && (
                  <span style={{ color: "var(--muted)", fontSize: 10 }}> +{bucket.unpriced_calls} unpriced</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
