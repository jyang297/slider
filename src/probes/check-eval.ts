import type { ActiveDeckContext, Finding, ReviewRequest, StepArtifact } from "../models.js";
import type { Recipe, RecipeCheck, RecipeMatch, RecipeTemplate } from "../recipes/contract.js";
import { rulesEngine } from "./engine-rules.js";
import type { ProbeEngine } from "./call.js";
import { buildProbeCallInput } from "./prompt.js";
import { runProbeCall } from "./call.js";
import type { ProbeCallRecord } from "./contract.js";

function findingId(prefix: string): string {
  return `${prefix}-${Math.random().toString(16).slice(2, 8)}`;
}

function evidenceFor(...steps: StepArtifact[]): string[] {
  return steps
    .flatMap((step) => [step.screenshot_path, step.dom_snapshot_path].filter((value): value is string => Boolean(value)))
    .slice(0, 4);
}

function findMatchedStep(match: RecipeMatch, steps: StepArtifact[]): StepArtifact | null {
  const filtered = match.viewport ? steps.filter((step) => step.viewport.name === match.viewport) : steps;
  if (match.kind === "any_step_has_signal") {
    return filtered.find((step) => step.observed_signals.includes(match.signal)) ?? null;
  }
  if (match.kind === "any_step_has_signals_all") {
    return filtered.find((step) => match.signals.every((signal) => step.observed_signals.includes(signal))) ?? null;
  }
  return null;
}

function matchHits(match: RecipeMatch, steps: StepArtifact[]): boolean {
  const filtered = match.viewport ? steps.filter((step) => step.viewport.name === match.viewport) : steps;
  if (match.kind === "no_step_has_signal") {
    return !filtered.some((step) => step.observed_signals.includes(match.signal));
  }
  return findMatchedStep(match, steps) !== null;
}

export function resolveExtraDeckContext(deck: ActiveDeckContext, path: string): string[] {
  const bracketMatch = path.match(/^([a-z_]+)\[(\d+)\]$/);
  if (!bracketMatch) return [];
  const field = bracketMatch[1] as keyof ActiveDeckContext;
  const index = Number(bracketMatch[2]);
  const value = deck[field];
  if (!Array.isArray(value)) return [];
  const item = value[index];
  return typeof item === "string" ? [item] : [];
}

function buildDeckContext(deck: ActiveDeckContext, extras: string[] | undefined): string[] {
  const base = [
    ...deck.global_guidance.slice(0, 1),
    ...deck.speaker_notes.slice(0, 2),
    ...deck.session_focus.slice(0, 2),
  ];
  if (!extras) return base;
  const extraResolved = extras.flatMap((path) => resolveExtraDeckContext(deck, path));
  return [...base, ...extraResolved];
}

function renderTemplate(template: RecipeTemplate, step: StepArtifact | null): string {
  if (typeof template === "string") return template;
  const requiredBboxName = template.requires_bbox;
  const bboxEntry = step && requiredBboxName
    ? step.element_bboxes.find((entry) => entry.name === requiredBboxName)
    : null;
  if (requiredBboxName && !bboxEntry) {
    return template.fallback;
  }
  return template.template.replace(/\{(bbox\.[a-zA-Z0-9_-]+\.(?:x|y|width|height)|viewport\.(?:width|height))\}/g, (_match, path: string) => {
    if (path.startsWith("bbox.")) {
      const [, name, field] = path.split(".");
      const entry = step?.element_bboxes.find((item) => item.name === name);
      if (!entry) return template.fallback;
      const index = field === "x" ? 0 : field === "y" ? 1 : field === "width" ? 2 : 3;
      return entry.bbox[index].toFixed(1);
    }
    if (path.startsWith("viewport.") && step) {
      const field = path.slice("viewport.".length);
      if (field === "width") return String(step.viewport.width);
      if (field === "height") return String(step.viewport.height);
    }
    return template.fallback;
  });
}

function renderCheckToFinding(
  check: RecipeCheck,
  deck: ActiveDeckContext,
  steps: StepArtifact[],
  matchedStep: StepArtifact | null,
): Finding {
  const evidenceSteps = check.evidence === "all_steps" ? steps : matchedStep ? [matchedStep] : [];
  return {
    finding_id: findingId(check.id),
    title: check.title,
    severity: check.severity,
    confidence: check.confidence,
    finding: check.finding,
    visual_observation: renderTemplate(check.visual_observation, matchedStep),
    interaction_observation: renderTemplate(check.interaction_observation, matchedStep),
    state_observation: renderTemplate(check.state_observation, matchedStep),
    deck_context: buildDeckContext(deck, check.extra_deck_context),
    likely_root_cause: check.root_cause,
    evidence_refs: evidenceFor(...evidenceSteps),
    suggested_followup: [...check.followups],
  };
}

export function evaluateSingleCheck(
  check: RecipeCheck,
  steps: StepArtifact[],
  deck: ActiveDeckContext,
): { hit: boolean; matchedStep: StepArtifact | null; finding: Finding | null } {
  if (!matchHits(check.match, steps)) {
    return { hit: false, matchedStep: null, finding: null };
  }
  const matchedStep = check.match.kind === "no_step_has_signal" ? null : findMatchedStep(check.match, steps);
  const finding = renderCheckToFinding(check, deck, steps, matchedStep);
  return { hit: true, matchedStep, finding };
}

function fallbackInfoFinding(deck: ActiveDeckContext, steps: StepArtifact[]): Finding {
  return {
    finding_id: findingId("info"),
    title: "Browser evidence captured without high-confidence issues",
    severity: "low",
    confidence: 0.63,
    finding: "The Day 1 probes completed and did not produce a focused modal, upload, or mobile issue for this run.",
    visual_observation: "Screenshots and DOM snapshots were captured for the requested journey.",
    interaction_observation: "The debugger completed the supported create-post path across the configured viewports.",
    state_observation: "This absence of findings does not prove correctness beyond the current probes.",
    deck_context: buildDeckContext(deck, undefined),
    likely_root_cause: "none",
    evidence_refs: evidenceFor(...steps),
    suggested_followup: [
      "Inspect the captured artifacts if you expected a regression.",
      "Expand probe coverage or add stronger UI signals for this surface.",
    ],
  };
}

export async function evaluateChecks(
  request: ReviewRequest,
  deck: ActiveDeckContext,
  recipe: Recipe,
  steps: StepArtifact[],
  enginesByKind: Record<string, ProbeEngine>,
): Promise<{ findings: Finding[]; calls: ProbeCallRecord[] }> {
  const findings: Finding[] = [];
  const calls: ProbeCallRecord[] = [];

  for (const check of recipe.checks) {
    const focusOverlap = check.focus.some((f) => request.focus.includes(f));
    if (!focusOverlap) continue;

    const input = buildProbeCallInput({
      check,
      request,
      deck,
      recipe,
      steps,
      recentChange: request.recentChange,
    });
    const requires = check.requires ?? "rules";
    const engine = enginesByKind[requires] ?? rulesEngine;
    const record = await runProbeCall({ engine, input, check, steps, deck });
    calls.push(record);
    if (record.output.finding) findings.push(record.output.finding);
  }

  if (findings.length === 0) {
    findings.push(fallbackInfoFinding(deck, steps));
  }

  return { findings, calls };
}
