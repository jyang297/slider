import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { loadProjectConfig, resolveAgainstRoot } from "../config/project.js";
import { defaultDeckRoot } from "../decks/store.js";
import { defaultRecipeRoot } from "../recipes/store.js";

function usage(): void {
  console.error("Usage: uiprobe use <deck-id> [--recipe <id>]");
  console.error("");
  console.error("Sets `deck` and `recipe` in uiprobe.config.json (recipe defaults to deck-id).");
  console.error("If no uiprobe.config.json exists, one is created at the current directory.");
}

function takeFlag(args: string[], name: string): string | null {
  const idx = args.indexOf(name);
  return idx !== -1 && idx < args.length - 1 ? args[idx + 1] : null;
}

export async function useCommand(args: string[]): Promise<void> {
  const deckId = args.find((arg) => !arg.startsWith("--")) ?? null;
  if (!deckId) {
    usage();
    process.exitCode = 1;
    return;
  }
  const recipeId = takeFlag(args, "--recipe") ?? deckId;

  const cwd = process.cwd();
  const { config, configPath, rootDir } = await loadProjectConfig(cwd);

  // Validate the deck and recipe directories actually exist before writing config.
  const inPackageDir = rootDir.endsWith("ui-probe");
  const deckRoot =
    resolveAgainstRoot(rootDir, config.decks_root) ??
    (inPackageDir ? path.resolve(rootDir, "decks") : defaultDeckRoot());
  const recipeRoot =
    resolveAgainstRoot(rootDir, config.recipes_root) ??
    (inPackageDir ? path.resolve(rootDir, "recipes") : defaultRecipeRoot());

  if (!existsSync(path.join(deckRoot, deckId))) {
    console.error(`deck not found: ${path.join(deckRoot, deckId)}`);
    console.error(`(deck root: ${deckRoot})`);
    process.exitCode = 1;
    return;
  }
  if (!existsSync(path.join(recipeRoot, recipeId))) {
    console.error(`recipe not found: ${path.join(recipeRoot, recipeId)}`);
    console.error(`(recipe root: ${recipeRoot})`);
    process.exitCode = 1;
    return;
  }

  const targetPath = configPath ?? path.join(cwd, "uiprobe.config.json");
  const existing = configPath
    ? (JSON.parse(await readFile(configPath, "utf-8")) as Record<string, unknown>)
    : ({} as Record<string, unknown>);
  const next = { ...existing, deck: deckId, recipe: recipeId };
  await writeFile(targetPath, `${JSON.stringify(next, null, 2)}\n`, "utf-8");

  const rel = path.relative(cwd, targetPath) || targetPath;
  console.log(`uiprobe use: ${deckId} (recipe: ${recipeId}) → ${rel}`);
  if (!configPath) {
    console.log(`  (created new config at ${rel})`);
  }
}
