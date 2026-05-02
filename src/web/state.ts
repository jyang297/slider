import { existsSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

import { loadProjectConfig, resolveAgainstRoot } from "../config/project.js";
import { defaultDeckRoot } from "../decks/store.js";
import { loadKnownSurfaces } from "../decks/surfaces.js";
import type { DeckDefinition, ReviewReport, ReviewRunBundle, SlideDefinition } from "../models.js";
import { defaultRecipeRoot, loadRecipe } from "../recipes/store.js";
import type { Recipe } from "../recipes/contract.js";

export interface UiPaths {
  cwd: string;
  rootDir: string;
  deckRoot: string;
  recipeRoot: string;
  deckId: string;
  recipeId: string;
  configPath: string | null;
}

export interface LatestRun {
  runId: string;
  runDir: string;
  reportMd: string;
  findings: ReviewReport["top_findings"];
  bundle: ReviewRunBundle;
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
  latestRun: Pick<LatestRun, "runId" | "runDir" | "reportMd" | "findings"> | null;
}

async function readJson<T>(filePath: string): Promise<T> {
  const content = await readFile(filePath, "utf-8");
  return JSON.parse(content) as T;
}

export async function resolveUiPaths(): Promise<UiPaths> {
  const cwd = process.cwd();
  const { config, configPath, rootDir } = await loadProjectConfig(cwd);
  const inPackageDir = rootDir.endsWith("ui-probe");
  const deckRoot =
    resolveAgainstRoot(rootDir, config.decks_root) ??
    (inPackageDir ? path.resolve(rootDir, "decks") : defaultDeckRoot());
  const recipeRoot =
    resolveAgainstRoot(rootDir, config.recipes_root) ??
    (inPackageDir ? path.resolve(rootDir, "recipes") : defaultRecipeRoot());

  if (!config.deck) {
    throw new Error(
      "uiprobe ui needs a default deck. Add 'deck' to uiprobe.config.json (e.g. { \"deck\": \"ui-debugger-lab\" }).",
    );
  }
  return {
    cwd,
    rootDir,
    deckRoot,
    recipeRoot,
    deckId: config.deck,
    recipeId: config.recipe ?? config.deck,
    configPath,
  };
}

export async function readUiState(paths: UiPaths): Promise<UiState> {
  const deck = await readJson<DeckDefinition>(path.join(paths.deckRoot, paths.deckId, "deck.json"));
  const slides = await readJson<SlideDefinition[]>(
    path.join(paths.deckRoot, paths.deckId, "slides.json"),
  );
  const recipe = await loadRecipe(paths.recipeRoot, paths.recipeId, { cwd: paths.rootDir });
  const knownSurfaces = await loadKnownSurfaces(paths.deckRoot, paths.deckId);

  const target = recipe.targets[0] ?? "about:blank";
  const latestRun = await loadLatestRun(paths.rootDir);

  return {
    config: {
      rootDir: paths.rootDir,
      configPath: paths.configPath,
      deckId: paths.deckId,
      recipeId: paths.recipeId,
    },
    deck,
    slides,
    recipe,
    knownSurfaces,
    target,
    latestRun: latestRun
      ? {
          runId: latestRun.runId,
          runDir: latestRun.runDir,
          reportMd: latestRun.reportMd,
          findings: latestRun.findings,
        }
      : null,
  };
}

export async function loadLatestRun(rootDir: string): Promise<LatestRun | null> {
  const runsDir = path.join(rootDir, ".uiprobe", "runs");
  if (!existsSync(runsDir)) return null;
  const entries = await readdir(runsDir, { withFileTypes: true });
  const dirs = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const candidates = await Promise.all(
    dirs.map(async (dir) => {
      const reportPath = path.join(runsDir, dir, "report.json");
      if (!existsSync(reportPath)) return null;
      const stats = await stat(reportPath);
      return { dir, reportPath, mtime: stats.mtimeMs };
    }),
  );
  const latest = candidates
    .filter((entry): entry is { dir: string; reportPath: string; mtime: number } => Boolean(entry))
    .sort((a, b) => b.mtime - a.mtime)[0];
  if (!latest) return null;
  const report = await readJson<ReviewReport>(latest.reportPath);
  const reportMd = await readFile(path.join(path.dirname(latest.reportPath), "report.md"), "utf-8");
  const runJsonPath = path.join(path.dirname(latest.reportPath), "run.json");
  const bundle = existsSync(runJsonPath)
    ? await readJson<ReviewRunBundle>(runJsonPath)
    : ({ run: { run_id: report.run_id, created_at: "" }, steps: [] } as unknown as ReviewRunBundle);
  return {
    runId: report.run_id,
    runDir: latest.dir,
    reportMd,
    findings: report.top_findings,
    bundle,
  };
}
