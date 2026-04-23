import { evaluateSingleCheck } from "./check-eval.js";
import type { ProbeEngine } from "./call.js";

export const rulesEngine: ProbeEngine = {
  name: "rules",
  version: "1",
  evaluate: async (_input, check, steps, deck) => {
    const result = evaluateSingleCheck(check, steps, deck);
    return {
      hit: result.hit,
      matchedStepId: result.matchedStep?.step_id ?? null,
      finding: result.finding,
    };
  },
};
