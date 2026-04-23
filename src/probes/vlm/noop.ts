import type { VLMAnalyzeArgs, VLMAnalyzeResult, VLMClient } from "./client.js";

export function createNoopVLMClient(reason: string): VLMClient {
  return {
    name: "noop",
    model: "none",
    async analyze(_args: VLMAnalyzeArgs): Promise<VLMAnalyzeResult> {
      return {
        judgement: null,
        raw_response: "",
        usage: null,
        error: `VLM skipped: ${reason}`,
      };
    },
  };
}
