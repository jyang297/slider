// Scenario plans are user/agent-editable JSON files describing a
// one-shot interaction test. They live at decks/<id>/scenarios/<slug>.json
// and can be re-run as many times as you like.

export type ScenarioStep =
  | ClickStep
  | TypeStep
  | UploadImageStep
  | UploadTextStep
  | WaitStep
  | WaitVisibleStep
  | PressKeyStep
  | SnapshotStep;

interface SelectorRef {
  // One of: a `data-uiprobe="<name>"` value (preferred), or a raw CSS selector.
  uiprobe?: string;
  selector?: string;
}

export interface ClickStep extends SelectorRef {
  kind: "click";
  optional?: boolean;
}

export interface TypeStep extends SelectorRef {
  kind: "type";
  text: string;
  delay_ms?: number;
}

export interface UploadImageStep extends SelectorRef {
  kind: "upload_image";
  width: number;
  height: number;
  // Reserved for future formats. Today only PNG is implemented.
  format?: "png";
  rgb?: [number, number, number];
  filename?: string;
}

export interface UploadTextStep extends SelectorRef {
  kind: "upload_text";
  filename: string;
  mime: string;
  contents: string;
}

export interface WaitStep {
  kind: "wait";
  ms: number;
}

export interface WaitVisibleStep extends SelectorRef {
  kind: "wait_visible";
  timeout_ms?: number;
}

export interface PressKeyStep {
  kind: "press_key";
  key: string;
}

export interface SnapshotStep {
  kind: "snapshot";
  label: string;
}

export type ScenarioAssertion =
  | { kind: "selector_visible"; uiprobe?: string; selector?: string; description?: string }
  | { kind: "text_contains"; text: string; uiprobe?: string; selector?: string; description?: string }
  | { kind: "console_includes"; pattern: string; description?: string }
  | { kind: "console_excludes"; pattern: string; description?: string }
  | {
      kind: "bbox_within_viewport";
      uiprobe?: string;
      selector?: string;
      padding_px?: number;
      description?: string;
    }
  | {
      kind: "bbox_min_size";
      uiprobe?: string;
      selector?: string;
      min_width?: number;
      min_height?: number;
      description?: string;
    };

export type ScenarioViewport =
  | "desktop"
  | "mobile"
  | { width: number; height: number; device_scale_factor?: number };

export interface ScenarioPlan {
  scenario_id: string;
  scenario_version: "1";
  query: string;
  description?: string;
  generated_at?: string;
  generated_by?: string;
  target?: string; // overrides recipe.targets[0]
  // Optional viewport override. Default: desktop (1440x960). "mobile" → 390x844.
  viewport?: ScenarioViewport;
  expectations?: string[]; // free-form prose for human/agent
  steps: ScenarioStep[];
  assertions?: ScenarioAssertion[];
}

export interface AssertionResult {
  index: number;
  kind: ScenarioAssertion["kind"];
  description: string;
  passed: boolean;
  detail?: string;
}

export interface ScenarioStepResult {
  index: number;
  kind: ScenarioStep["kind"];
  ok: boolean;
  note: string;
  selector_used?: string;
  duration_ms: number;
  screenshot_path?: string;
}

export interface ScenarioResult {
  scenario_id: string;
  query: string;
  target: string;
  started_at: string;
  finished_at: string;
  status: "pass" | "fail" | "error";
  steps: ScenarioStepResult[];
  assertions: AssertionResult[];
  error?: string;
}
