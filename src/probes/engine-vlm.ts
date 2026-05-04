import { recordVlmUsage } from "../config/cost.js";
import type { ProbeEngine } from "./call.js";
import type { VLMClient } from "./vlm/client.js";

function findingId(prefix: string): string {
  return `${prefix}-${Math.random().toString(16).slice(2, 8)}`;
}

export interface VLMEngineOptions {
  client: VLMClient;
  outputDir: string;
}

export function createVLMEngine(options: VLMEngineOptions): ProbeEngine {
  return {
    name: `vlm:${options.client.name}`,
    version: options.client.model,
    evaluate: async (input, check, steps, _deck) => {
      const result = await options.client.analyze({ input, check, outputDir: options.outputDir });
      await recordVlmUsage({
        cmd: "review:vlm",
        provider: options.client.name,
        model: options.client.model,
        usage: result.usage,
        context: { check_id: check.id },
      });
      if (!result.judgement) {
        return { hit: false, matchedStepId: null, finding: null };
      }
      const judgement = result.judgement;
      if (!judgement.hit) {
        return { hit: false, matchedStepId: input.evidence.step_refs[0]?.step_id ?? null, finding: null };
      }
      const matchedStepId = input.evidence.step_refs[0]?.step_id ?? null;
      const matchedStep = matchedStepId ? steps.find((step) => step.step_id === matchedStepId) ?? null : null;
      const evidenceSteps = check.evidence === "all_steps" ? steps : matchedStep ? [matchedStep] : steps.slice(0, 1);
      const evidenceRefs = evidenceSteps
        .flatMap((step) => [step.screenshot_path, step.dom_snapshot_path].filter((value): value is string => Boolean(value)))
        .slice(0, 4);
      return {
        hit: true,
        matchedStepId,
        finding: {
          finding_id: findingId(check.id),
          title: check.title,
          severity: judgement.severity,
          confidence: judgement.confidence,
          finding: judgement.finding,
          visual_observation: judgement.visual_observation,
          interaction_observation: judgement.interaction_observation,
          state_observation: judgement.state_observation,
          deck_context: [
            ...input.deck.guidance.map((entry) => entry.value),
            ...input.deck.extra_guidance,
          ],
          likely_root_cause: judgement.root_cause,
          evidence_refs: evidenceRefs,
          suggested_followup: judgement.followups,
        },
      };
    },
  };
}
