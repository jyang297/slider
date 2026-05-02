export interface DeckDefinition {
  deck_id: string;
  name: string;
  app_id: string;
  goal: string;
  global_guidance: string[];
  style_rules: string[];
  interaction_principles: string[];
}

export interface SlideDefinition {
  slide_id: string;
  deck_id: string;
  surface_type: string;
  route_pattern: string;
  surface_id: string;
  title: string;
  expected_outcome: string;
  journey_refs: string[];
  target_elements: string[];
  speaker_notes: string[];
  special_checks: string[];
  recent_changes: string[];
  known_risks: string[];
}

export interface RecipeStep {
  kind: "click" | "upload" | "wait" | "check_signal" | "snapshot";
  selector?: string;
  signal?: string;
  on_true?: string;
  on_false?: string;
  missing_signal?: string;
  optional?: boolean;
  label?: string;
  action?: string;
}

export interface RecipeJourney {
  steps: RecipeStep[];
}

export interface RecipeCheck {
  id: string;
  task_description: string;
  focus: string[];
  match: { kind: string; signal?: string; signals?: string[] };
  severity: string;
  confidence: number;
  title: string;
  finding: string;
  root_cause: string;
}

export interface Recipe {
  recipe_id: string;
  recipe_version: string;
  targets: string[];
  selectors: Record<string, string[]>;
  signals: Record<string, { kind: string; selector: string; tolerance?: number }>;
  tracked_modals: Array<{ name: string; selector: string }>;
  tracked_bboxes: Array<{ name: string; selector: string }>;
  journeys: Record<string, RecipeJourney>;
  checks: RecipeCheck[];
}

export interface Finding {
  finding_id: string;
  title: string;
  severity: string;
  confidence: number;
  finding: string;
  visual_observation: string;
  interaction_observation: string;
  state_observation: string;
  deck_context: string[];
  likely_root_cause: string;
  evidence_refs: string[];
  suggested_followup: string[];
}

export interface UiState {
  config: {
    rootDir: string;
    configPath: string | null;
    deckId: string;
    recipeId: string;
  };
  deck: DeckDefinition;
  slides: SlideDefinition[];
  recipe: Recipe;
  knownSurfaces: string[];
  target: string;
  latestRun: {
    runId: string;
    runDir: string;
    reportMd: string;
    findings: Finding[];
  } | null;
}

export interface AnnotateTarget {
  name: string;
  kind: "modal" | "bbox";
  acked: boolean;
  selectorHint: string | null;
  screenshotUrl: string | null;
  bbox: [number, number, number, number] | null;
  viewport: { name: string; width: number; height: number } | null;
  stepLabel: string | null;
}
