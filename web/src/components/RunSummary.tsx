import type { Finding, UiState } from "../types";

interface Props {
  run: NonNullable<UiState["latestRun"]>;
}

function bySeverity(findings: Finding[]): Record<string, number> {
  const counts: Record<string, number> = { high: 0, medium: 0, low: 0, critical: 0 };
  for (const finding of findings) {
    counts[finding.severity] = (counts[finding.severity] ?? 0) + 1;
  }
  return counts;
}

export default function RunSummary({ run }: Props): JSX.Element {
  const counts = bySeverity(run.findings);
  const total = run.findings.length;
  const segments: string[] = [];
  if (counts.critical > 0) segments.push(`${counts.critical} critical`);
  if (counts.high > 0) segments.push(`${counts.high} high`);
  if (counts.medium > 0) segments.push(`${counts.medium} medium`);
  if (counts.low > 0) segments.push(`${counts.low} low`);

  return (
    <div className="summary">
      <span className="counts">
        {total} finding{total === 1 ? "" : "s"}
        {segments.length > 0 ? ` · ${segments.join(", ")}` : ""}
      </span>
      <span style={{ flex: 1 }} />
      <span style={{ fontFamily: 'ui-monospace, "SF Mono", Menlo, monospace', fontSize: 11 }}>
        run: {run.runId.slice(0, 12)}…
      </span>
    </div>
  );
}
