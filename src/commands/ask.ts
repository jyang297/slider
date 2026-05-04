import path from "node:path";

import { readFile } from "node:fs/promises";

import { loadProjectConfig, resolveAgainstRoot } from "../config/project.js";
import { resolveApiKey, resolveModelSelection } from "../config/store.js";
import { defaultDeckRoot } from "../decks/store.js";
import type { DeckDefinition, SlideDefinition } from "../models.js";
import type { ScenarioPlan } from "../scenarios/contract.js";
import { generatePlanFromQuery } from "../scenarios/plan.js";
import { runScenario } from "../scenarios/run.js";
import { deleteScenario, listScenarios, loadScenario, saveScenario, scenarioPathFor, slugify, validatePlan } from "../scenarios/store.js";
import { defaultRecipeRoot, loadRecipe } from "../recipes/store.js";
import { scanSourceForSurfaces } from "../recipes/scanner.js";

function usage(): void {
  console.error("Usage:");
  console.error("  uiprobe ask \"<natural-language query>\"   — generate plan via LLM, save, and run");
  console.error("                                            options: --save <slug>  --dry-run  --print  --headed");
  console.error("                                                     --model <provider>:<id>");
  console.error("  uiprobe ask --new \"<query>\" [--save <slug>] — write a stub scenario (no LLM, no run)");
  console.error("  uiprobe ask --scenario <slug>              — run a previously-saved plan");
  console.error("  uiprobe ask --plan-file <path>             — run a plan from an explicit file path");
  console.error("  uiprobe ask --list                          — list saved scenarios for the active deck");
  console.error("  uiprobe ask --delete <slug>                 — remove a saved scenario file");
  console.error("");
  console.error("Saved plans live at: <decks_root>/<deck-id>/scenarios/<slug>.md");
  console.error("Frontmatter is YAML; the body below it is free-form notes for humans.");
  console.error("Re-run after editing with: uiprobe ask --scenario <slug>");
}

function templateSkillMd(slug: string, query: string): string {
  return [
    "---",
    `scenario_id: ${slug}`,
    'scenario_version: "1"',
    `query: ${JSON.stringify(query)}`,
    'description: ""',
    "steps:",
    "  - kind: snapshot",
    "    label: baseline",
    "assertions: []",
    "---",
    "",
    `# ${slug}`,
    "",
    `> ${query}`,
    "",
    "## Notes",
    "",
    "Edit the frontmatter above to describe what to test. Common starting points:",
    "",
    "- Add `steps[]`: click, type, upload_image, wait_visible, press_key, snapshot",
    "- Add `assertions[]`: selector_visible, text_contains, console_includes",
    "",
    "## Why this scenario exists",
    "",
    "(Free-form prose. Survives across re-runs.)",
    "",
  ].join("\n");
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
    throw new Error("uiprobe ask needs a default deck. Add 'deck' to uiprobe.config.json or run: uiprobe use <deck-id>");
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

function summarizePlan(plan: ScenarioPlan): string {
  const lines: string[] = [];
  lines.push(`scenario_id: ${plan.scenario_id}`);
  lines.push(`query: ${plan.query}`);
  if (plan.description) lines.push(`description: ${plan.description}`);
  if (plan.expectations?.length) {
    lines.push("expectations:");
    for (const item of plan.expectations) lines.push(`  - ${item}`);
  }
  lines.push(`steps (${plan.steps.length}):`);
  for (let i = 0; i < plan.steps.length; i += 1) {
    const s = plan.steps[i];
    lines.push(`  ${String(i + 1).padStart(2)}. ${JSON.stringify(s)}`);
  }
  if (plan.assertions?.length) {
    lines.push(`assertions (${plan.assertions.length}):`);
    for (const a of plan.assertions) lines.push(`  - ${JSON.stringify(a)}`);
  }
  return lines.join("\n");
}

function printResult(plan: ScenarioPlan, result: Awaited<ReturnType<typeof runScenario>>): void {
  console.log("");
  console.log(`uiprobe ask: ${result.status.toUpperCase()}`);
  console.log(`  scenario:   ${plan.scenario_id}`);
  console.log(`  target:     ${result.target}`);
  console.log(`  steps:      ${result.steps.filter((s) => s.ok).length}/${result.steps.length} ok`);
  console.log(`  assertions: ${result.assertions.filter((a) => a.passed).length}/${result.assertions.length} passed`);
  if (result.error) {
    console.log(`  error:      ${result.error}`);
  }
  for (const step of result.steps) {
    const mark = step.ok ? "✓" : "✗";
    console.log(`    ${mark} step ${step.index + 1} (${step.kind}) — ${step.note}`);
  }
  for (const a of result.assertions) {
    const mark = a.passed ? "✓" : "✗";
    console.log(`    ${mark} ${a.kind}: ${a.description}${a.detail ? ` — ${a.detail}` : ""}`);
  }
}

async function loadPlanFromArgs(
  ctx: ResolvedContext,
  args: string[],
): Promise<ScenarioPlan | null> {
  const scenarioId = takeFlag(args, "--scenario");
  if (scenarioId) {
    return loadScenario(ctx.deckRoot, ctx.deckId, scenarioId);
  }
  const planFile = takeFlag(args, "--plan-file");
  if (planFile) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(path.resolve(ctx.cwd, planFile), "utf-8");
    return validatePlan(JSON.parse(raw));
  }
  return null;
}

export async function askCommand(args: string[]): Promise<void> {
  if (args.length === 0 || hasFlag(args, "--help") || hasFlag(args, "-h")) {
    usage();
    process.exitCode = args.length === 0 ? 1 : 0;
    return;
  }

  const ctx = await resolveContext();

  if (hasFlag(args, "--list")) {
    const saved = await listScenarios(ctx.deckRoot, ctx.deckId);
    if (saved.length === 0) {
      console.log(`(no saved scenarios for deck '${ctx.deckId}')`);
      console.log(`  scenarios live at: ${path.relative(ctx.cwd, path.join(ctx.deckRoot, ctx.deckId, "scenarios"))}/`);
      return;
    }
    console.log(`saved scenarios for deck '${ctx.deckId}':`);
    for (const id of saved) console.log(`  ${id}`);
    return;
  }

  const deleteSlug = takeFlag(args, "--delete");
  if (deleteSlug) {
    const removed = await deleteScenario(ctx.deckRoot, ctx.deckId, deleteSlug);
    if (removed) {
      console.log(`removed scenario '${deleteSlug}'`);
    } else {
      console.error(`scenario '${deleteSlug}' not found`);
      process.exitCode = 1;
    }
    return;
  }

  const newQuery = takeFlag(args, "--new");
  if (newQuery) {
    const overrideSlug = takeFlag(args, "--save");
    const slug = overrideSlug ? slugify(overrideSlug) : slugify(newQuery);
    const filePath = scenarioPathFor(ctx.deckRoot, ctx.deckId, slug);
    const { existsSync } = await import("node:fs");
    if (existsSync(filePath) && !hasFlag(args, "--force")) {
      console.error(`scenario '${slug}' already exists at ${filePath}`);
      console.error("pass --force to overwrite, or pick a different --save slug");
      process.exitCode = 1;
      return;
    }
    const { writeFile, mkdir } = await import("node:fs/promises");
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, templateSkillMd(slug, newQuery), "utf-8");
    console.log(`wrote stub scenario: ${path.relative(ctx.cwd, filePath)}`);
    console.log(`edit it: $EDITOR ${path.relative(ctx.cwd, filePath)}`);
    console.log(`run it:  uiprobe ask --scenario ${slug}`);
    return;
  }

  // 1) Run an already-saved or external plan
  let plan = await loadPlanFromArgs(ctx, args);

  // 2) Otherwise treat the first non-flag arg as the natural-language query
  if (!plan) {
    const query = args.find((a) => !a.startsWith("--")) ?? null;
    if (!query) {
      usage();
      process.exitCode = 1;
      return;
    }
    const recipe = await loadRecipe(ctx.recipeRoot, ctx.recipeId, { cwd: ctx.rootDir });
    const target = recipe.targets[0];
    if (!target) {
      throw new Error(`recipe '${ctx.recipeId}' has no targets — cannot run a scenario`);
    }
    const discovered = recipe.source?.scan?.length
      ? await scanSourceForSurfaces(recipe.source.scan.map((rel) => path.resolve(ctx.rootDir, rel)))
      : [];

    // Pull deck + slides so deck guidance reaches the planner.
    let deck: DeckDefinition | null = null;
    let slides: SlideDefinition[] = [];
    try {
      deck = JSON.parse(await readFile(path.join(ctx.deckRoot, ctx.deckId, "deck.json"), "utf-8")) as DeckDefinition;
    } catch { /* missing or unreadable — fine */ }
    try {
      slides = JSON.parse(await readFile(path.join(ctx.deckRoot, ctx.deckId, "slides.json"), "utf-8")) as SlideDefinition[];
    } catch { /* missing or unreadable — fine */ }

    const modelFlag = takeFlag(args, "--model");
    const model = await resolveModelSelection(modelFlag);
    const key = await resolveApiKey(model.provider);
    if (!key) {
      throw new Error(
        `uiprobe ask: no API key for provider '${model.provider}'. Set ${model.provider.toUpperCase()}_API_KEY in .env, or run: uiprobe config set-key ${model.provider}`,
      );
    }

    const guidanceCount = (deck?.global_guidance?.length ?? 0) + slides.reduce((acc, s) => acc + s.speaker_notes.length + s.special_checks.length, 0);
    console.log(
      `[uiprobe ask] generating plan via ${model.provider}:${model.model}` +
        (guidanceCount > 0 ? ` (with ${guidanceCount} guidance entr${guidanceCount === 1 ? "y" : "ies"})` : "") +
        "…",
    );
    plan = await generatePlanFromQuery({ query, recipe, discovered, target, model, apiKey: key.key, deck, slides });
    const overrideSlug = takeFlag(args, "--save");
    if (overrideSlug) plan.scenario_id = slugify(overrideSlug);

    const savedPath = await saveScenario(ctx.deckRoot, ctx.deckId, plan);
    const rel = path.relative(ctx.cwd, savedPath);
    console.log(`[uiprobe ask] saved plan: ${rel}`);

    if (hasFlag(args, "--print") || hasFlag(args, "--dry-run")) {
      console.log("");
      console.log(summarizePlan(plan));
    }
    if (hasFlag(args, "--dry-run")) {
      console.log("");
      console.log("[uiprobe ask] --dry-run: not executing. Edit the plan and re-run with:");
      console.log(`  uiprobe ask --scenario ${plan.scenario_id}`);
      return;
    }
  }

  // Run the plan
  const recipe = await loadRecipe(ctx.recipeRoot, ctx.recipeId, { cwd: ctx.rootDir });
  const target = plan.target ?? recipe.targets[0];
  if (!target) {
    throw new Error("scenario has no target — set plan.target or recipe.targets[0]");
  }
  const outputDir = path.resolve(ctx.cwd, ".uiprobe", "runs", `ask-${plan.scenario_id}-${Date.now()}`);
  const headed = hasFlag(args, "--headed");
  const result = await runScenario({ plan, target, outputDir, headed });

  // Persist the result alongside artifacts.
  const { writeFile } = await import("node:fs/promises");
  await writeFile(path.join(outputDir, "scenario-result.json"), `${JSON.stringify(result, null, 2)}\n`, "utf-8");

  printResult(plan, result);
  console.log("");
  console.log(`artifacts: ${path.relative(ctx.cwd, outputDir)}`);

  if (result.status === "fail") {
    process.exitCode = 2;
  } else if (result.status === "error") {
    process.exitCode = 1;
  }
}
