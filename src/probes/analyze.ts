import type { ActiveDeckContext, Finding, ReviewRequest, StepArtifact } from "../models.js";
import type { Recipe } from "../recipes/contract.js";
import type { ProbeEngine } from "./call.js";
import { evaluateChecks } from "./check-eval.js";
import type { ProbeCallRecord } from "./contract.js";

export async function analyzeReview(
  request: ReviewRequest,
  deck: ActiveDeckContext,
  recipe: Recipe,
  steps: StepArtifact[],
  enginesByKind: Record<string, ProbeEngine>,
): Promise<{ findings: Finding[]; calls: ProbeCallRecord[] }> {
  return evaluateChecks(request, deck, recipe, steps, enginesByKind);
}
