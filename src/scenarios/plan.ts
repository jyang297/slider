// Generate a ScenarioPlan from a natural-language query using a VLM-capable
// model. The same factory we use for VLM checks supplies the client; whichever
// provider the user has configured (anthropic/openai/openrouter) will work.

import { recordVlmUsage } from "../config/cost.js";
import type { DeckDefinition, ModelSelection, SlideDefinition } from "../models.js";
import type { Recipe } from "../recipes/contract.js";
import type { DiscoveredSurface } from "../recipes/scanner.js";
import type { VLMUsage } from "../probes/vlm/client.js";
import type { ScenarioPlan } from "./contract.js";
import { slugify, validatePlan } from "./store.js";

interface ChatCallResult {
  text: string;
  usage: VLMUsage | null;
}

export interface PlanGenerateArgs {
  query: string;
  recipe: Recipe;
  discovered: DiscoveredSurface[];
  target: string;
  model: ModelSelection;
  apiKey: string;
  deck?: DeckDefinition | null;
  slides?: SlideDefinition[];
}

const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["scenario_id", "scenario_version", "query", "steps"],
  properties: {
    scenario_id: { type: "string" },
    scenario_version: { type: "string", enum: ["1"] },
    query: { type: "string" },
    description: { type: "string" },
    expectations: { type: "array", items: { type: "string" } },
    steps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: true,
        required: ["kind"],
        properties: {
          kind: {
            type: "string",
            enum: ["click", "type", "upload_image", "upload_text", "wait", "wait_visible", "press_key", "snapshot"],
          },
        },
      },
    },
    assertions: {
      type: "array",
      items: {
        type: "object",
        required: ["kind"],
        additionalProperties: true,
        properties: {
          kind: {
            type: "string",
            enum: [
            "selector_visible",
            "text_contains",
            "console_includes",
            "console_excludes",
            "bbox_within_viewport",
            "bbox_min_size",
          ],
          },
        },
      },
    },
  },
} as const;

const EXAMPLE_PLAN = `Example output (mirror this exact shape — every step has a top-level "kind" field):
{
  "scenario_id": "verify-escape-closes-modal",
  "scenario_version": "1",
  "query": "<copy of the original query>",
  "description": "Opens the composer and presses Escape to dismiss it.",
  "expectations": ["Composer modal opens", "Escape closes it"],
  "steps": [
    { "kind": "click", "uiprobe": "composer-trigger" },
    { "kind": "wait_visible", "uiprobe": "composer-modal", "timeout_ms": 2000 },
    { "kind": "snapshot", "label": "modal-open" },
    { "kind": "press_key", "key": "Escape" },
    { "kind": "wait", "ms": 300 },
    { "kind": "snapshot", "label": "after-escape" }
  ],
  "assertions": [
    { "kind": "selector_visible", "uiprobe": "composer-trigger", "description": "trigger still mounted after dismiss" }
  ]
}`;

function deckGuidanceLines(args: PlanGenerateArgs): string[] {
  const lines: string[] = [];
  const deckNotes = args.deck?.global_guidance ?? [];
  if (deckNotes.length > 0) {
    lines.push("Deck-wide guidance from the human (apply when planning):");
    for (const item of deckNotes) lines.push(`- ${item}`);
  }
  const allSlideNotes: string[] = [];
  for (const slide of args.slides ?? []) {
    for (const note of slide.speaker_notes) {
      allSlideNotes.push(`[${slide.slide_id}] ${note}`);
    }
    for (const check of slide.special_checks) {
      allSlideNotes.push(`[${slide.slide_id}] (special check) ${check}`);
    }
  }
  if (allSlideNotes.length > 0) {
    if (lines.length > 0) lines.push("");
    lines.push("Slide-level guidance (the human's per-page expectations):");
    for (const item of allSlideNotes) lines.push(`- ${item}`);
  }
  return lines;
}

function buildSystemPrompt(args: PlanGenerateArgs): string {
  const trackedNames = [
    ...args.recipe.tracked_modals.map((m) => m.name),
    ...args.recipe.tracked_bboxes.map((b) => b.name),
    ...args.discovered.map((d) => d.name),
  ];
  const distinct = [...new Set(trackedNames)].sort();
  const guidance = deckGuidanceLines(args);
  return [
    "You are a UI test plan generator for the uiprobe debugger.",
    "Given a natural-language query, you produce a structured plan that drives a real browser.",
    "",
    "Output schema (return JSON matching this exactly):",
    " - scenario_id: kebab-case slug derived from the query",
    " - scenario_version: must be '1'",
    " - query: copy of the input query",
    " - description: one-sentence explanation of what the plan tests",
    " - expectations: array of plain-language expectations (what should happen)",
    " - steps: array of step objects (see kinds below)",
    " - assertions: array of post-execution assertions (selector_visible, text_contains, console_includes)",
    "",
    "Step kinds:",
    " - click {uiprobe?: <name>, selector?: <css>, optional?: bool} — click an element. Prefer 'uiprobe'.",
    " - type {uiprobe?, selector?, text} — type into an input.",
    " - upload_image {uiprobe?, selector?, width, height, format?: 'png', rgb?: [r,g,b], filename?} — synthesizes a PNG and uploads.",
    " - upload_text {uiprobe?, selector?, filename, mime, contents} — uploads a text fixture.",
    " - wait {ms} — sleep.",
    " - wait_visible {uiprobe?, selector?, timeout_ms?} — wait for an element to be visible.",
    " - press_key {key} — keyboard input (e.g. 'Escape', 'Enter').",
    " - snapshot {label} — capture a screenshot.",
    "",
    "Assertion kinds:",
    " - selector_visible {uiprobe?, selector?, description?} — DOM-visible, but does NOT verify on-screen position. Pair with bbox_within_viewport for layout checks.",
    " - text_contains {uiprobe?, selector?, text, description?}",
    " - console_includes {pattern, description?} — fires when a matching console event was observed.",
    " - console_excludes {pattern, description?} — fires when NO matching console event was observed. Use this for negative checks like 'no Hydration warning' or 'no [error]' messages.",
    " - bbox_within_viewport {uiprobe?, selector?, padding_px?, description?} — element's bounding box is fully inside the current viewport. Use for off-screen / overflow / clipping bugs.",
    " - bbox_min_size {uiprobe?, selector?, min_width?, min_height?, description?} — element is at least N×M pixels. Use for tappability (44px button) or 'is the icon big enough'.",
    "",
    "Tracked surface names available (use these in 'uiprobe' fields when applicable):",
    distinct.map((name) => `  - ${name}`).join("\n"),
    "",
    `Target URL: ${args.target}`,
    "",
    "Viewport (top-level scenario field): default is desktop (1440×960). Set `viewport: mobile` (390×844) for any query mentioning phone / mobile / breakpoint / small screen. You may also pass `{ width: N, height: M }`.",
    "",
    ...(guidance.length > 0 ? guidance : []),
    ...(guidance.length > 0 ? [""] : []),
    "Be conservative: prefer existing tracked names over guessing new selectors. Add a snapshot near interesting state changes. Always end with at least one assertion that would fail if the queried behavior didn't happen. If deck guidance describes desired UI properties (e.g. \"the heading must be centered\"), bake those into your assertions where the query implies it.",
    "",
    EXAMPLE_PLAN,
  ].join("\n");
}

function normalizeStepShape(step: unknown): unknown {
  if (!step || typeof step !== "object") return step;
  const obj = step as Record<string, unknown>;
  if (typeof obj.kind === "string") return step;
  const keys = Object.keys(obj);
  if (keys.length === 1) {
    const kind = keys[0];
    const inner = obj[kind];
    if (inner && typeof inner === "object") {
      return { kind, ...(inner as Record<string, unknown>) };
    }
  }
  return step;
}

function normalizePlanShape(parsed: unknown): unknown {
  if (!parsed || typeof parsed !== "object") return parsed;
  const obj = parsed as Record<string, unknown>;
  if (Array.isArray(obj.steps)) {
    obj.steps = obj.steps.map(normalizeStepShape) as unknown[];
  }
  if (Array.isArray(obj.assertions)) {
    obj.assertions = obj.assertions.map(normalizeStepShape) as unknown[];
  }
  return obj;
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatBody {
  model: string;
  messages: ChatMessage[];
  max_tokens?: number;
  max_completion_tokens?: number;
  response_format?:
    | { type: "json_object" }
    | { type: "json_schema"; json_schema: { name: string; strict: boolean; schema: Record<string, unknown> } };
}

// GPT-5 / o-series renamed max_tokens to max_completion_tokens. Other models
// still accept the legacy field. Pick the right key based on the model id.
function tokenLimitField(modelId: string): "max_tokens" | "max_completion_tokens" {
  const newApi = /^(gpt-5|gpt-4\.1|o[1-9])(-|$)/i.test(modelId) || /\/gpt-5/.test(modelId) || /\/o[1-9]/.test(modelId);
  return newApi ? "max_completion_tokens" : "max_tokens";
}

function endpointFor(provider: string): { baseURL: string; extraHeaders: Record<string, string> } | null {
  if (provider === "openai") return { baseURL: "https://api.openai.com/v1", extraHeaders: {} };
  if (provider === "openrouter") {
    return {
      baseURL: "https://openrouter.ai/api/v1",
      extraHeaders: { "HTTP-Referer": "https://github.com/anthropics/uiprobe", "X-Title": "uiprobe" },
    };
  }
  return null;
}

async function callOpenAICompatible(
  base: { baseURL: string; extraHeaders: Record<string, string> },
  apiKey: string,
  body: ChatBody,
): Promise<ChatCallResult> {
  const response = await fetch(`${base.baseURL}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
      ...base.extraHeaders,
    },
    body: JSON.stringify(body),
  });
  const responseText = await response.text();
  if (!response.ok) {
    throw new Error(`plan generation failed: ${response.status} ${responseText.slice(0, 500)}`);
  }
  const parsed = JSON.parse(responseText) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      prompt_tokens_details?: { cached_tokens?: number };
    };
  };
  const usage: VLMUsage | null = parsed.usage
    ? {
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: parsed.usage.prompt_tokens_details?.cached_tokens ?? 0,
        input_tokens: parsed.usage.prompt_tokens ?? 0,
        output_tokens: parsed.usage.completion_tokens ?? 0,
      }
    : null;
  return { text: parsed.choices?.[0]?.message?.content ?? "", usage };
}

async function callAnthropic(apiKey: string, model: string, system: string, user: string): Promise<ChatCallResult> {
  let Anthropic: typeof import("@anthropic-ai/sdk").default;
  try {
    ({ default: Anthropic } = await import("@anthropic-ai/sdk"));
  } catch (error) {
    throw new Error(`failed to load @anthropic-ai/sdk: ${error instanceof Error ? error.message : String(error)}`);
  }
  const client = new Anthropic({ apiKey });
  const response = await client.messages.create({
    model,
    max_tokens: 4096,
    system,
    messages: [{ role: "user", content: user }],
    output_config: {
      effort: "high",
      format: { type: "json_schema", schema: PLAN_SCHEMA as unknown as Record<string, unknown> },
    },
  });
  const block = response.content.find((c) => c.type === "text");
  const usage: VLMUsage = {
    cache_creation_input_tokens: response.usage.cache_creation_input_tokens ?? 0,
    cache_read_input_tokens: response.usage.cache_read_input_tokens ?? 0,
    input_tokens: response.usage.input_tokens,
    output_tokens: response.usage.output_tokens,
  };
  return { text: block && block.type === "text" ? block.text : "", usage };
}

function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  }
  return trimmed;
}

export async function generatePlanFromQuery(args: PlanGenerateArgs): Promise<ScenarioPlan> {
  const system = buildSystemPrompt(args);
  const user = `Query: ${args.query}\n\nReturn a single JSON object matching the schema. No prose outside the JSON.`;

  let result: ChatCallResult;
  if (args.model.provider === "anthropic") {
    result = await callAnthropic(args.apiKey, args.model.model, system, user);
  } else {
    const endpoint = endpointFor(args.model.provider);
    if (!endpoint) {
      throw new Error(`provider '${args.model.provider}' is not wired for plan generation`);
    }
    // Step shapes are heterogeneous (click/type/upload differ), so closed
    // strict json_schema mode is impractical. Use json_object + post-validate.
    const tokenField = tokenLimitField(args.model.model);
    const body: ChatBody = {
      model: args.model.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_object" },
    };
    body[tokenField] = 4096;
    result = await callOpenAICompatible(endpoint, args.apiKey, body);
  }
  await recordVlmUsage({
    cmd: "ask:plan",
    provider: args.model.provider,
    model: args.model.model,
    usage: result.usage,
    context: { query: args.query },
  });

  const cleaned = stripJsonFence(result.text);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (error) {
    throw new Error(`plan generation: model returned non-JSON response: ${(error as Error).message}\n${cleaned.slice(0, 500)}`);
  }
  parsed = normalizePlanShape(parsed);
  const plan = validatePlan(parsed);
  // Always keep the original query (defend against the model rewriting it).
  plan.query = args.query;
  plan.scenario_id = plan.scenario_id || slugify(args.query);
  plan.generated_at = new Date().toISOString();
  plan.generated_by = `${args.model.provider}:${args.model.model}`;
  return plan;
}
