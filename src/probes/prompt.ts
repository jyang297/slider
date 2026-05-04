import type { ActiveDeckContext, RecentChange, ReviewRequest, StepArtifact } from "../models.js";
import type { Recipe, RecipeCheck } from "../recipes/contract.js";
import { resolveExtraDeckContext } from "./check-eval.js";
import type { ProbeCallInput, StepEvidenceRef } from "./contract.js";

const PROMPT_SCHEMA_VERSION = "1";

function stepToEvidenceRef(step: StepArtifact): StepEvidenceRef {
  return {
    step_id: step.step_id,
    viewport: step.viewport.name,
    screenshot_path: step.screenshot_path,
    dom_snapshot_path: step.dom_snapshot_path,
    observed_signals: [...step.observed_signals],
    element_bboxes: step.element_bboxes.map((item) => ({ ...item })),
  };
}

export function buildProbeCallInput(args: {
  check: RecipeCheck;
  request: ReviewRequest;
  deck: ActiveDeckContext;
  recipe: Recipe;
  steps: StepArtifact[];
  recentChange: RecentChange;
}): ProbeCallInput {
  const { check, request, deck, recipe, steps, recentChange } = args;
  const viewportFilter = check.match.kind !== "no_step_has_signal" ? check.match.viewport ?? null : null;
  const relevantSteps = viewportFilter ? steps.filter((step) => step.viewport.name === viewportFilter) : steps;

  const baseGuidance: Array<{ source: string; value: string }> = [
    ...deck.global_guidance.slice(0, 1).map((value) => ({ source: "global_guidance", value })),
    ...deck.speaker_notes.slice(0, 2).map((value) => ({ source: "speaker_notes", value })),
    ...deck.session_focus.slice(0, 2).map((value) => ({ source: "session_focus", value })),
  ];

  const extraGuidance = (check.extra_deck_context ?? []).flatMap((path) => resolveExtraDeckContext(deck, path));

  return {
    system: {
      role: "UI debugger probe",
      schema_version: PROMPT_SCHEMA_VERSION,
      output_contract: "Finding",
    },
    task: {
      check_id: check.id,
      task_description: check.task_description,
      focus: [...request.focus],
    },
    recent_change: { summary: recentChange.summary, source: recentChange.source },
    deck: {
      deck_id: deck.deck_id,
      slide_id: deck.slide_id,
      slide_title: deck.slide_title,
      expected_outcome: deck.expected_outcome,
      guidance: baseGuidance,
      extra_guidance: extraGuidance,
      parent_slide_id: deck.parent_slide_id,
      parent_slide_title: deck.parent_slide_title,
      // Cap to 4 entries to keep the system prompt tight; the agent doesn't
      // need to see every page note when judging a child surface.
      parent_guidance: deck.parent_guidance.slice(0, 4),
    },
    recipe: {
      recipe_id: recipe.recipe_id,
      recipe_version: recipe.recipe_version,
      check_id: check.id,
      match: check.match,
      evidence_mode: check.evidence,
    },
    evidence: {
      viewport_filter: viewportFilter,
      step_refs: relevantSteps.map(stepToEvidenceRef),
    },
  };
}
