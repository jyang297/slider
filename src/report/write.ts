import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ReportArtifactIndex, ReviewRunBundle, ReviewReport } from "../models.js";
import type { ProbeCallRecord } from "../probes/contract.js";

function markdownForReport(report: ReviewReport): string {
  const guidance = report.active_guidance.map((item) => `- [${item.source}] ${item.value}`).join("\n");
  const findings = report.top_findings
    .map((finding) => {
      const followups = finding.suggested_followup.map((item) => `  - ${item}`).join("\n");
      return [
        `## ${finding.title}`,
        ``,
        `- Severity: ${finding.severity}`,
        `- Confidence: ${finding.confidence}`,
        `- Finding: ${finding.finding}`,
        `- Visual observation: ${finding.visual_observation}`,
        `- Interaction observation: ${finding.interaction_observation}`,
        `- State observation: ${finding.state_observation}`,
        `- Root cause: ${finding.likely_root_cause}`,
        `- Deck context: ${finding.deck_context.join(" | ")}`,
        `- Suggested follow-up:`,
        followups,
      ].join("\n");
    })
    .join("\n\n");

  const recentChangeLine = report.recent_change.summary
    ? `Recent change (${report.recent_change.source}): ${report.recent_change.summary}`
    : `Recent change: none`;

  return [
    `# UI Probe Report`,
    ``,
    `Run: ${report.run_id}`,
    `Deck: ${report.active_deck.deck_id}`,
    `Slide: ${report.active_deck.slide_id}`,
    `Recipe: ${report.active_recipe.recipe_id} (v${report.active_recipe.recipe_version}), journey ${report.active_recipe.journey_id}`,
    recentChangeLine,
    ``,
    `## Summary`,
    ``,
    report.summary,
    ``,
    `## Active Guidance`,
    ``,
    guidance || "- none",
    ``,
    `## Top Findings`,
    ``,
    findings,
    ``,
    `## Missing Signals`,
    ``,
    ...report.missing_signals.map((item) => `- ${item}`),
    ``,
    `## Artifacts`,
    ``,
    `- report.json`,
    `- ${report.artifacts.index}`,
    `- trace: see artifacts/index.json`,
  ].join("\n");
}

async function persistProbeCalls(
  resolvedOutputDir: string,
  calls: ProbeCallRecord[],
): Promise<Array<{ call_id: string; check_id: string; call_path: string; hit: boolean; finding_id: string | null }>> {
  const probesDir = path.join(resolvedOutputDir, "artifacts", "probes");
  const index: Array<{ call_id: string; check_id: string; call_path: string; hit: boolean; finding_id: string | null }> = [];
  for (const call of calls) {
    const dir = path.join(probesDir, call.check_id);
    await mkdir(dir, { recursive: true });
    const relativePath = path.join("artifacts", "probes", call.check_id, "call.json");
    const absolutePath = path.join(resolvedOutputDir, relativePath);
    await writeFile(absolutePath, JSON.stringify(call, null, 2));
    index.push({
      call_id: call.call_id,
      check_id: call.check_id,
      call_path: relativePath,
      hit: call.output.hit,
      finding_id: call.output.finding?.finding_id ?? null,
    });
  }
  return index;
}

export async function writeRunOutputs(
  run: ReviewRunBundle & { report: ReviewReport },
  calls: ProbeCallRecord[],
  outputDir: string,
): Promise<{ reportJson: string; reportMd: string; indexJson: string }> {
  const resolvedOutputDir = path.resolve(outputDir);
  const artifactsDir = path.join(resolvedOutputDir, "artifacts");
  await mkdir(artifactsDir, { recursive: true });

  const reportJsonPath = path.join(resolvedOutputDir, "report.json");
  const reportMdPath = path.join(resolvedOutputDir, "report.md");
  const runJsonPath = path.join(resolvedOutputDir, "run.json");
  const indexJsonPath = path.join(artifactsDir, "index.json");

  const probeIndex = await persistProbeCalls(resolvedOutputDir, calls);

  const artifactIndex: ReportArtifactIndex = {
    run_id: run.run.run_id,
    report_json: "report.json",
    report_md: "report.md",
    trace_zip: run.artifacts.trace_zip,
    active_recipe: run.active_recipe,
    steps: run.steps.map((step) => ({
      step_id: step.step_id,
      screenshot_path: step.screenshot_path,
      dom_snapshot_path: step.dom_snapshot_path,
    })),
    findings: run.report.top_findings.map((finding) => ({
      finding_id: finding.finding_id,
      evidence_refs: finding.evidence_refs,
    })),
    probes: probeIndex,
  };

  await writeFile(runJsonPath, JSON.stringify(run, null, 2));
  await writeFile(reportJsonPath, JSON.stringify(run.report, null, 2));
  await writeFile(reportMdPath, markdownForReport(run.report));
  await writeFile(indexJsonPath, JSON.stringify(artifactIndex, null, 2));

  return {
    reportJson: reportJsonPath,
    reportMd: reportMdPath,
    indexJson: indexJsonPath,
  };
}
