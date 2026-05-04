export type Severity = "critical" | "high" | "medium" | "low";

export interface RecentChange {
  summary: string | null;
  source: "cli" | "git" | null;
}

export interface ModelSelection {
  provider: string;
  model: string;
  source: "cli" | "config" | "default";
}

export interface ReviewRequest {
  target: string;
  journey: string;
  focus: string[];
  deckId: string;
  recipeId: string;
  sessionFocus: string[];
  outputDir: string;
  viewportMode: string;
  recentChange: RecentChange;
  modelFlag: string | null;
  headed: boolean;
  interactive: boolean;
  scope: ReviewScope | null;
}

export interface ReviewScope {
  // Final, ready-to-filter set of surface names. Empty set means "no checks
  // matched scope" — caller should treat that as a noop with a warning.
  surfaces: string[];
  // Where the scope came from (for stdout / report visibility).
  sourceFiles: string[];
  explicitSurfaces: string[];
}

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

export interface ActiveDeckContext {
  deck_id: string;
  slide_id: string;
  slide_title: string;
  surface_type: string;
  expected_outcome: string;
  target_elements: string[];
  global_guidance: string[];
  speaker_notes: string[];
  special_checks: string[];
  recent_changes: string[];
  known_risks: string[];
  session_focus: string[];
  match_reason: string;
  parent_slide_id: string | null;
  parent_slide_title: string | null;
  parent_guidance: string[];
}

export interface StepArtifact {
  step_id: string;
  label: string;
  action: string;
  url: string;
  viewport: {
    name: string;
    width: number;
    height: number;
  };
  screenshot_path: string | null;
  dom_snapshot_path: string | null;
  console_events: string[];
  text_summary: string[];
  observed_signals: string[];
  network_summary: {
    requests: number;
    failed_requests: number;
  };
  active_slide_id: string;
  visible_modals: Array<{ name: string; selector: string }>;
  element_bboxes: Array<{ name: string; selector: string; bbox: [number, number, number, number] }>;
}

export interface Finding {
  finding_id: string;
  title: string;
  severity: Severity;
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

export interface ReportArtifactIndex {
  run_id: string;
  report_json: string;
  report_md: string;
  trace_zip: string | null;
  active_recipe: {
    recipe_id: string;
    recipe_version: string;
    journey_id: string;
  };
  steps: Array<{
    step_id: string;
    screenshot_path: string | null;
    dom_snapshot_path: string | null;
  }>;
  findings: Array<{
    finding_id: string;
    evidence_refs: string[];
  }>;
  probes: Array<{
    call_id: string;
    check_id: string;
    call_path: string;
    hit: boolean;
    finding_id: string | null;
  }>;
}

export interface ReviewReport {
  run_id: string;
  summary: string;
  active_deck: {
    deck_id: string;
    slide_id: string;
    session_focus: string[];
  };
  active_recipe: {
    recipe_id: string;
    recipe_version: string;
    journey_id: string;
  };
  active_guidance: Array<{
    source: "global_guidance" | "speaker_notes" | "session_focus";
    value: string;
  }>;
  recent_change: RecentChange;
  top_findings: Finding[];
  missing_signals: string[];
  artifacts: {
    report_md: string;
    index: string;
  };
}

export interface ReviewRunBundle {
  run: {
    run_id: string;
    created_at: string;
  };
  request: ReviewRequest;
  active_deck: ActiveDeckContext;
  active_recipe: {
    recipe_id: string;
    recipe_version: string;
    journey_id: string;
  };
  recent_change: RecentChange;
  journey: {
    name: string;
  };
  steps: StepArtifact[];
  artifacts: {
    report_json: string;
    report_md: string;
    index_json: string;
    trace_zip: string | null;
  };
  signals: {
    missing: string[];
  };
}

export interface BrowserRunArtifacts {
  steps: StepArtifact[];
  trace_zip: string | null;
  missing_signals: string[];
}
