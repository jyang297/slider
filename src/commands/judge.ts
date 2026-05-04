import { existsSync } from "node:fs";
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { recordVlmUsage } from "../config/cost.js";
import { loadProjectConfig, resolveAgainstRoot } from "../config/project.js";
import { resolveApiKey, resolveModelSelection } from "../config/store.js";
import { defaultDeckRoot } from "../decks/store.js";
import type { DeckDefinition, ReviewReport, ReviewRunBundle, SlideDefinition, StepArtifact } from "../models.js";
import type { ProbeCallInput, StepEvidenceRef } from "../probes/contract.js";
import type { RecipeCheck } from "../recipes/contract.js";
import type { VLMAnalyzeArgs } from "../probes/vlm/client.js";
import { vlmClientFor } from "../probes/vlm/registry.js";
import { defaultRecipeRoot, loadRecipe } from "../recipes/store.js";

function usage(): void {
  console.error("Usage: uiprobe judge \"<question>\" [--model <provider>:<id>] [--run <run-dir>]");
  console.error("");
  console.error("Asks the configured VLM to look at the most recent run's snapshots + your deck");
  console.error("guidance and answer your question. No recipe edits required.");
  console.error("");
  console.error("Examples:");
  console.error("  uiprobe judge \"is the page colorful and does it have a sidebar?\"");
  console.error("  uiprobe judge \"is the hero region polished or generic?\" --model openai:gpt-5-mini");
  console.error("  uiprobe judge \"...\" --run .uiprobe/runs/<dir>     # judge an older run");
}

function takeFlag(args: string[], name: string): string | null {
  const idx = args.indexOf(name);
  return idx !== -1 && idx < args.length - 1 ? args[idx + 1] : null;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

interface ResolvedContext {
  cwd: string;
  rootDir: string;
  deckRoot: string;
  recipeRoot: string;
  deckId: string;
  recipeId: string;
}

async function resolveContext(): Promise<ResolvedContext> {
  const cwd = process.cwd();
  const { config, rootDir } = await loadProjectConfig(cwd);
  const inPackageDir = rootDir.endsWith("ui-probe");
  const deckRoot =
    resolveAgainstRoot(rootDir, config.decks_root) ??
    (inPackageDir ? path.resolve(rootDir, "decks") : defaultDeckRoot());
  const recipeRoot =
    resolveAgainstRoot(rootDir, config.recipes_root) ??
    (inPackageDir ? path.resolve(rootDir, "recipes") : defaultRecipeRoot());
  if (!config.deck) {
    throw new Error("uiprobe judge needs a default deck. Run: uiprobe use <deck-id>");
  }
  return {
    cwd,
    rootDir,
    deckRoot,
    recipeRoot,
    deckId: config.deck,
    recipeId: config.recipe ?? config.deck,
  };
}

interface RunSelection {
  runDir: string;
  bundle: ReviewRunBundle;
  reportMd: string;
}

async function findLatestRun(rootDir: string): Promise<RunSelection | null> {
  const runsDir = path.join(rootDir, ".uiprobe", "runs");
  if (!existsSync(runsDir)) return null;
  const entries = await readdir(runsDir, { withFileTypes: true });
  const dirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  let latestPath: string | null = null;
  let latestMtime = 0;
  for (const dir of dirs) {
    const reportPath = path.join(runsDir, dir, "report.json");
    if (!existsSync(reportPath)) continue;
    const stats = await stat(reportPath);
    if (stats.mtimeMs > latestMtime) {
      latestMtime = stats.mtimeMs;
      latestPath = path.join(runsDir, dir);
    }
  }
  if (!latestPath) return null;
  return loadRunDir(latestPath);
}

async function loadRunDir(runDir: string): Promise<RunSelection | null> {
  const runJson = path.join(runDir, "run.json");
  if (!existsSync(runJson)) return null;
  const bundle = JSON.parse(await readFile(runJson, "utf-8")) as ReviewRunBundle;
  const reportMdPath = path.join(runDir, "report.md");
  const reportMd = existsSync(reportMdPath) ? await readFile(reportMdPath, "utf-8") : "";
  return { runDir, bundle, reportMd };
}

function stepToEvidenceRef(step: StepArtifact): StepEvidenceRef {
  return {
    step_id: step.step_id,
    viewport: step.viewport.name,
    screenshot_path: step.screenshot_path,
    dom_snapshot_path: step.dom_snapshot_path,
    observed_signals: [...step.observed_signals],
    element_bboxes: step.element_bboxes.map((entry) => ({ ...entry })),
  };
}

function pickActiveSlide(slides: SlideDefinition[], target: string): SlideDefinition | null {
  if (slides.length <= 1) return slides[0] ?? null;
  try {
    const url = new URL(target);
    const route = url.protocol === "file:" ? `/${url.pathname.split("/").pop() ?? ""}` : url.pathname || "/";
    const exact = slides.find((slide) => slide.route_pattern === route);
    if (exact) return exact;
  } catch {
    // ignore parse error
  }
  return slides[0] ?? null;
}

export async function judgeCommand(args: string[]): Promise<void> {
  if (args.length === 0 || hasFlag(args, "--help") || hasFlag(args, "-h")) {
    usage();
    process.exitCode = args.length === 0 ? 1 : 0;
    return;
  }

  const query = args.find((arg) => !arg.startsWith("--"));
  if (!query) {
    usage();
    process.exitCode = 1;
    return;
  }

  const ctx = await resolveContext();
  const explicitRun = takeFlag(args, "--run");
  const run = explicitRun
    ? await loadRunDir(path.resolve(ctx.cwd, explicitRun))
    : await findLatestRun(ctx.rootDir);
  if (!run) {
    console.error("uiprobe judge: no captured run found.");
    console.error("  Run `uiprobe review` first to capture screenshots, then judge that run.");
    process.exitCode = 1;
    return;
  }

  // Load deck + slides
  let deck: DeckDefinition | null = null;
  let slides: SlideDefinition[] = [];
  try {
    deck = JSON.parse(await readFile(path.join(ctx.deckRoot, ctx.deckId, "deck.json"), "utf-8")) as DeckDefinition;
  } catch { /* ok */ }
  try {
    slides = JSON.parse(await readFile(path.join(ctx.deckRoot, ctx.deckId, "slides.json"), "utf-8")) as SlideDefinition[];
  } catch { /* ok */ }

  // Resolve model + key
  const modelFlag = takeFlag(args, "--model");
  const model = await resolveModelSelection(modelFlag);
  const key = await resolveApiKey(model.provider);
  if (!key) {
    console.error(
      `uiprobe judge: no API key for provider '${model.provider}'. Set ${model.provider.toUpperCase()}_API_KEY in .env, or run: uiprobe config set-key ${model.provider}`,
    );
    process.exitCode = 1;
    return;
  }

  // Build the VLMAnalyzeArgs by hand (no recipe check needed)
  const recipe = await loadRecipe(ctx.recipeRoot, ctx.recipeId, { cwd: ctx.rootDir });
  const target = run.bundle.request.target;
  const slide = pickActiveSlide(slides, target);
  const guidance: Array<{ source: string; value: string }> = [];
  for (const item of deck?.global_guidance ?? []) guidance.push({ source: "global_guidance", value: item });
  for (const item of slide?.speaker_notes ?? []) guidance.push({ source: "speaker_notes", value: item });
  for (const item of slide?.special_checks ?? []) guidance.push({ source: "special_checks", value: item });

  const stepsForEvidence = run.bundle.steps.slice(0, 6); // cap context size

  const synthCheck: RecipeCheck = {
    id: "manual-judgement",
    task_description: query,
    focus: ["manual"],
    match: { kind: "any_step_has_signal", signal: "n/a" },
    evidence: "all_steps",
    severity: "medium",
    confidence: 0.7,
    title: query,
    finding: "",
    visual_observation: "",
    interaction_observation: "",
    state_observation: "",
    root_cause: "manual",
    followups: [],
    requires: "vlm",
    vlm_prompt: `Answer the user's question using the captured screenshots and the deck guidance. Be specific about what you see; cite element positions or visual properties when relevant. The "hit" field should mean: does the question reveal an issue worth fixing? If everything looks correct per the guidance, set hit=false and explain plainly. The "finding" field should be your direct answer to the question.`,
  };

  const input: ProbeCallInput = {
    system: { role: "uiprobe judge", schema_version: "1", output_contract: "Finding" },
    task: { check_id: "manual-judgement", task_description: query, focus: ["manual"] },
    recent_change: { summary: null, source: null },
    deck: {
      deck_id: deck?.deck_id ?? ctx.deckId,
      slide_id: slide?.slide_id ?? "manual",
      slide_title: slide?.title ?? "manual judgement",
      expected_outcome: slide?.expected_outcome ?? "",
      guidance,
      extra_guidance: [],
      parent_slide_id: null,
      parent_slide_title: null,
      parent_guidance: [],
    },
    recipe: {
      recipe_id: recipe.recipe_id,
      recipe_version: recipe.recipe_version,
      check_id: "manual-judgement",
      match: synthCheck.match,
      evidence_mode: "all_steps",
    },
    evidence: {
      viewport_filter: null,
      step_refs: stepsForEvidence.map(stepToEvidenceRef),
    },
  };

  const analyzeArgs: VLMAnalyzeArgs = { input, check: synthCheck, outputDir: run.runDir };

  const client = vlmClientFor(model.provider, { apiKey: key.key, model: model.model });
  if (!client) {
    console.error(`uiprobe judge: provider '${model.provider}' not wired for VLM. Supported: anthropic, openai, openrouter.`);
    process.exitCode = 1;
    return;
  }

  console.log(`[uiprobe judge] asking ${model.provider}:${model.model} (${guidance.length} guidance entries · ${stepsForEvidence.length} screenshots)…`);
  const result = await client.analyze(analyzeArgs);
  await recordVlmUsage({
    cmd: "judge",
    provider: model.provider,
    model: model.model,
    usage: result.usage,
    context: { deck: ctx.deckId, query },
  });

  const output = {
    query,
    run_dir: run.runDir,
    model: `${model.provider}:${model.model}`,
    guidance_used: guidance,
    judgement: result.judgement,
    raw_response: result.raw_response,
    usage: result.usage,
    error: result.error,
  };
  const outPath = path.join(run.runDir, `judge-${Date.now()}.json`);
  await writeFile(outPath, `${JSON.stringify(output, null, 2)}\n`, "utf-8");

  console.log("");
  if (result.error) {
    console.log(`[uiprobe judge] error: ${result.error}`);
  }
  if (result.judgement) {
    console.log(`hit:        ${result.judgement.hit ? "yes (something to fix)" : "no (looks ok per the question)"}`);
    console.log(`severity:   ${result.judgement.severity}`);
    console.log(`confidence: ${result.judgement.confidence.toFixed(2)}`);
    console.log("");
    console.log("answer:");
    console.log(`  ${result.judgement.finding}`);
    console.log("");
    console.log("what the model saw:");
    console.log(`  visual:      ${result.judgement.visual_observation}`);
    console.log(`  interaction: ${result.judgement.interaction_observation}`);
    console.log(`  state:       ${result.judgement.state_observation}`);
    if (result.judgement.followups.length > 0) {
      console.log("");
      console.log("suggested follow-ups:");
      for (const item of result.judgement.followups) console.log(`  - ${item}`);
    }
  } else {
    console.log("(model did not return a parseable judgement — see raw_response in the saved file)");
  }
  if (result.usage) {
    console.log("");
    console.log(`tokens:     in=${result.usage.input_tokens} out=${result.usage.output_tokens}`);
  }
  console.log("");
  console.log(`saved: ${path.relative(ctx.cwd, outPath)}`);
}
