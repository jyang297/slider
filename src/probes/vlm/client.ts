import type { Severity } from "../../models.js";
import type { RecipeCheck } from "../../recipes/contract.js";
import type { ProbeCallInput } from "../contract.js";

export interface VLMJudgement {
  hit: boolean;
  severity: Severity;
  confidence: number;
  finding: string;
  visual_observation: string;
  interaction_observation: string;
  state_observation: string;
  root_cause: string;
  followups: string[];
}

export interface VLMUsage {
  cache_creation_input_tokens: number;
  cache_read_input_tokens: number;
  input_tokens: number;
  output_tokens: number;
}

export interface VLMAnalyzeArgs {
  input: ProbeCallInput;
  check: RecipeCheck;
  outputDir: string;
}

export interface VLMAnalyzeResult {
  judgement: VLMJudgement | null;
  raw_response: string;
  usage: VLMUsage | null;
  error: string | null;
}

export interface VLMClient {
  name: string;
  model: string;
  analyze(args: VLMAnalyzeArgs): Promise<VLMAnalyzeResult>;
}
