import type { ActiveDeckContext, Finding, StepArtifact } from "../models.js";
import type { RecipeCheck } from "../recipes/contract.js";
import type { ProbeCallInput, ProbeCallRecord } from "./contract.js";

export interface EvaluationOutcome {
  hit: boolean;
  matchedStepId: string | null;
  finding: Finding | null;
}

export interface ProbeEngine {
  name: string;
  version: string;
  evaluate: (
    input: ProbeCallInput,
    check: RecipeCheck,
    steps: StepArtifact[],
    deck: ActiveDeckContext,
  ) => Promise<EvaluationOutcome>;
}

export async function runProbeCall(args: {
  engine: ProbeEngine;
  input: ProbeCallInput;
  check: RecipeCheck;
  steps: StepArtifact[];
  deck: ActiveDeckContext;
}): Promise<ProbeCallRecord> {
  const outcome = await args.engine.evaluate(args.input, args.check, args.steps, args.deck);
  return {
    call_id: args.check.id,
    check_id: args.check.id,
    produced_at: new Date().toISOString(),
    input: args.input,
    output: {
      engine: args.engine.name,
      engine_version: args.engine.version,
      hit: outcome.hit,
      matched_step_id: outcome.matchedStepId,
      finding: outcome.finding,
    },
  };
}
