import ActiveGuidance from "../ActiveGuidance";
import EmptyState from "../EmptyState";
import FindingCard from "../FindingCard";
import JudgePanel from "../JudgePanel";
import type { Finding, UiState } from "../../types";

interface SeverityBucket {
  key: "fix-first" | "triage" | "optional";
  label: string;
  findings: Finding[];
}

function bucketFindings(findings: Finding[]): SeverityBucket[] {
  const buckets: Record<SeverityBucket["key"], Finding[]> = {
    "fix-first": [],
    "triage": [],
    "optional": [],
  };
  for (const finding of findings) {
    if (finding.severity === "critical" || finding.severity === "high") {
      buckets["fix-first"].push(finding);
    } else if (finding.severity === "medium") {
      buckets["triage"].push(finding);
    } else {
      buckets["optional"].push(finding);
    }
  }
  return [
    { key: "fix-first", label: "Fix first", findings: buckets["fix-first"] },
    { key: "triage", label: "Triage", findings: buckets["triage"] },
    { key: "optional", label: "Optional", findings: buckets["optional"] },
  ];
}

interface Props {
  state: UiState;
  onChange: () => Promise<void> | void;
}

export default function FindingsSection({ state, onChange }: Props): JSX.Element {
  if (!state.latestRun) {
    return (
      <div>
        <h1 className="section-title">Findings</h1>
        <p className="section-sub">Latest run results — what to fix, triage, or ignore.</p>
        <EmptyState target={state.target} />
      </div>
    );
  }

  const buckets = bucketFindings(state.latestRun.findings);
  const fixCount = buckets[0].findings.length;
  const triageCount = buckets[1].findings.length;
  const optionalCount = buckets[2].findings.length;
  const total = state.latestRun.findings.length;

  return (
    <div>
      <h1 className="section-title">Findings</h1>
      <p className="section-sub">
        Latest run · {total} finding{total === 1 ? "" : "s"} ·{" "}
        <code style={{ fontSize: 11 }}>{state.latestRun.runId.slice(0, 12)}…</code>
      </p>

      <div className="tldr">
        {fixCount > 0 ? (
          <span className="pill fix-first">{fixCount} to fix</span>
        ) : (
          <span className="pill clear">no high-severity issues</span>
        )}
        {triageCount > 0 && <span className="pill triage">{triageCount} to triage</span>}
        {optionalCount > 0 && <span className="pill optional">{optionalCount} optional</span>}
      </div>

      <ActiveGuidance state={state} />
      <JudgePanel state={state} />

      {total === 0 && <p className="empty">No findings on the latest run.</p>}

      {buckets.map((bucket) =>
        bucket.findings.length === 0 ? null : (
          <div key={bucket.key} className={`severity-section ${bucket.key}`}>
            <h2>
              <span className="marker" />
              {bucket.label} · {bucket.findings.length}
            </h2>
            {bucket.findings.map((finding) => (
              <FindingCard
                key={finding.finding_id}
                finding={finding}
                state={state}
                defaultOpen={bucket.key === "fix-first"}
                onChange={onChange}
              />
            ))}
          </div>
        ),
      )}
    </div>
  );
}
