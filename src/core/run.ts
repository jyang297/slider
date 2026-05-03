import { randomUUID } from "node:crypto";
import path from "node:path";

import type { ActiveDeckContext, ModelSelection, ReviewReport, ReviewRequest, ReviewRunBundle } from "../models.js";
import { analyzeReview } from "../probes/analyze.js";
import type { ProbeEngine } from "../probes/call.js";
import type { ProbeCallRecord } from "../probes/contract.js";
import { rulesEngine } from "../probes/engine-rules.js";
import { createVLMEngine } from "../probes/engine-vlm.js";
import { createNoopVLMClient } from "../probes/vlm/noop.js";
import { supportedVlmProviders, vlmClientFor } from "../probes/vlm/registry.js";
import type { Recipe } from "../recipes/contract.js";
import { runPlaywrightReview } from "../runner/playwright.js";

function nowIso(): string {
  return new Date().toISOString();
}

export interface CreateRunInputs {
  request: ReviewRequest;
  activeDeck: ActiveDeckContext;
  recipe: Recipe;
  model: ModelSelection;
  apiKey: string | null;
  deckRoot: string;
}

export interface CreateRunResult {
  bundle: ReviewRunBundle & { report: ReviewReport };
  calls: ProbeCallRecord[];
  activeModel: ModelSelection;
  vlmSkipReason: string | null;
}

function recipeNeedsVLM(recipe: Recipe): boolean {
  return recipe.checks.some((check) => check.requires === "vlm");
}

function buildEngines(args: {
  recipe: Recipe;
  model: ModelSelection;
  apiKey: string | null;
  outputDir: string;
}): { engines: Record<string, ProbeEngine>; vlmSkipReason: string | null } {
  const { recipe, model, apiKey, outputDir } = args;
  const engines: Record<string, ProbeEngine> = { rules: rulesEngine };
  if (!recipeNeedsVLM(recipe)) {
    return { engines, vlmSkipReason: null };
  }
  const supported = supportedVlmProviders();
  let reason: string | null = null;
  if (!supported.includes(model.provider)) {
    reason = `provider '${model.provider}' not wired for VLM (supported: ${supported.join(", ")})`;
  } else if (!apiKey) {
    reason = `no ${model.provider} API key configured (run: uiprobe config set-key ${model.provider})`;
  } else {
    const client = vlmClientFor(model.provider, { apiKey, model: model.model });
    if (client) {
      engines.vlm = createVLMEngine({ client, outputDir });
      return { engines, vlmSkipReason: null };
    }
    reason = `failed to instantiate VLM client for provider '${model.provider}'`;
  }
  const noop = createNoopVLMClient(reason);
  engines.vlm = createVLMEngine({ client: noop, outputDir });
  return { engines, vlmSkipReason: reason };
}

export async function createRun(inputs: CreateRunInputs): Promise<CreateRunResult> {
  const { request, activeDeck, recipe, model, apiKey, deckRoot } = inputs;
  const runId = `run_${randomUUID()}`;
  const resolvedOutputDir = path.resolve(request.outputDir);
  const browserArtifacts = await runPlaywrightReview(request, activeDeck, recipe, resolvedOutputDir, deckRoot);

  const { engines, vlmSkipReason } = buildEngines({
    recipe,
    model,
    apiKey,
    outputDir: resolvedOutputDir,
  });
  const analysis = await analyzeReview(request, activeDeck, recipe, browserArtifacts.steps, engines);

  const activeRecipe = {
    recipe_id: recipe.recipe_id,
    recipe_version: recipe.recipe_version,
    journey_id: request.journey,
  };

  const report: ReviewReport = {
    run_id: runId,
    summary: `Captured ${browserArtifacts.steps.length} steps for ${activeDeck.slide_id} across ${request.viewportMode}.`,
    active_deck: {
      deck_id: activeDeck.deck_id,
      slide_id: activeDeck.slide_id,
      session_focus: activeDeck.session_focus,
    },
    active_recipe: activeRecipe,
    active_guidance: [
      ...activeDeck.global_guidance.map((value) => ({ source: "global_guidance" as const, value })),
      ...activeDeck.speaker_notes.map((value) => ({ source: "speaker_notes" as const, value })),
      ...activeDeck.session_focus.map((value) => ({ source: "session_focus" as const, value })),
    ],
    recent_change: request.recentChange,
    top_findings: analysis.findings,
    missing_signals: browserArtifacts.missing_signals,
    artifacts: {
      report_md: "report.md",
      index: "artifacts/index.json",
    },
  };

  const bundle: ReviewRunBundle & { report: ReviewReport } = {
    run: {
      run_id: runId,
      created_at: nowIso(),
    },
    request,
    active_deck: activeDeck,
    active_recipe: activeRecipe,
    recent_change: request.recentChange,
    journey: {
      name: request.journey,
    },
    steps: browserArtifacts.steps,
    artifacts: {
      report_json: "report.json",
      report_md: "report.md",
      index_json: "artifacts/index.json",
      trace_zip: browserArtifacts.trace_zip,
    },
    signals: {
      missing: report.missing_signals,
    },
    report,
  };

  return { bundle, calls: analysis.calls, activeModel: model, vlmSkipReason };
}
