import type { Finding, RecentChange, StepArtifact } from "../models.js";
import type { RecipeMatch } from "../recipes/contract.js";

export interface ProbeCallInput {
  system: {
    role: string;
    schema_version: string;
    output_contract: string;
  };
  task: {
    check_id: string;
    task_description: string;
    focus: string[];
  };
  recent_change: RecentChange;
  deck: {
    deck_id: string;
    slide_id: string;
    slide_title: string;
    expected_outcome: string;
    guidance: Array<{ source: string; value: string }>;
    extra_guidance: string[];
    parent_slide_id: string | null;
    parent_slide_title: string | null;
    parent_guidance: string[];
  };
  recipe: {
    recipe_id: string;
    recipe_version: string;
    check_id: string;
    match: RecipeMatch;
    evidence_mode: "matched_step" | "all_steps";
  };
  evidence: {
    viewport_filter: string | null;
    step_refs: Array<StepEvidenceRef>;
  };
}

export interface StepEvidenceRef {
  step_id: string;
  viewport: string;
  screenshot_path: string | null;
  dom_snapshot_path: string | null;
  observed_signals: string[];
  element_bboxes: StepArtifact["element_bboxes"];
}

export interface ProbeCallOutput {
  engine: string;
  engine_version: string;
  hit: boolean;
  matched_step_id: string | null;
  finding: Finding | null;
}

export interface ProbeCallRecord {
  call_id: string;
  check_id: string;
  produced_at: string;
  input: ProbeCallInput;
  output: ProbeCallOutput;
}
