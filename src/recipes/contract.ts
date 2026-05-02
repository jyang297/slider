import type { Severity } from "../models.js";

export type SignalRule =
  | { kind: "visible"; selector: string }
  | { kind: "enabled"; selector: string }
  | { kind: "disabled"; selector: string }
  | { kind: "bbox_off_center"; selector: string; tolerance: number };

export type RecipeStep =
  | {
      kind: "click";
      selector: string;
      optional?: boolean;
      wait_ms?: number;
      missing_signal?: string;
      missing_report?: string;
      note_on_success?: string;
      note_on_missing?: string;
    }
  | {
      kind: "upload";
      selector: string;
      file: { name: string; mime: string; contents: string };
      optional?: boolean;
      wait_ms?: number;
      missing_signal?: string;
      missing_report?: string;
      note_on_success?: string;
      note_on_missing?: string;
    }
  | { kind: "wait"; ms: number }
  | {
      kind: "check_signal";
      signal: string;
      on_true?: string;
      on_false?: string;
      note_on_true?: string;
      note_on_false?: string;
      merge_with_last_note?: boolean;
    }
  | {
      kind: "snapshot";
      label: string;
      action: string;
      summary?: string[];
    };

export interface RecipeJourney {
  steps: RecipeStep[];
}

export type RecipeMatch =
  | { kind: "no_step_has_signal"; signal: string; viewport?: string }
  | { kind: "any_step_has_signal"; signal: string; viewport?: string }
  | { kind: "any_step_has_signals_all"; signals: string[]; viewport?: string };

export type RecipeTemplate =
  | string
  | { template: string; fallback: string; requires_bbox?: string };

export interface RecipeCheck {
  id: string;
  task_description: string;
  focus: string[];
  match: RecipeMatch;
  evidence: "matched_step" | "all_steps";
  severity: Severity;
  confidence: number;
  title: string;
  finding: string;
  visual_observation: RecipeTemplate;
  interaction_observation: RecipeTemplate;
  state_observation: RecipeTemplate;
  root_cause: string;
  followups: string[];
  extra_deck_context?: string[];
  requires?: "rules" | "vlm";
  vlm_prompt?: string;
}

export interface RecipeSource {
  scan: string[];
  derive_selectors?: boolean;
  derive_tracked_bboxes?: boolean;
}

export interface Recipe {
  recipe_id: string;
  recipe_version: string;
  targets: string[];
  source?: RecipeSource;
  selectors: Record<string, string[]>;
  signals: Record<string, SignalRule>;
  tracked_modals: Array<{ name: string; selector: string }>;
  tracked_bboxes: Array<{ name: string; selector: string }>;
  journeys: Record<string, RecipeJourney>;
  checks: RecipeCheck[];
}

export interface ActiveRecipe {
  recipe_id: string;
  recipe_version: string;
  journey_id: string;
}
