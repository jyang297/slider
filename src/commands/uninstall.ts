import { existsSync } from "node:fs";
import { readFile, rm, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";

import { loadProjectConfig, resolveAgainstRoot } from "../config/project.js";
import { defaultDeckRoot } from "../decks/store.js";
import { defaultRecipeRoot } from "../recipes/store.js";
import { scanSourceForSurfaces } from "../recipes/scanner.js";
import { AGENT_SKILL_BODY } from "./init.js";

interface Removal {
  rel: string;
  abs: string;
  reason: string;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

function usage(): void {
  console.error("Usage: slider uninstall [options]");
  console.error("");
  console.error("Remove slider's project-local files. Conservative by default.");
  console.error("");
  console.error("Options:");
  console.error("  --user        also remove ~/.slider/ (credentials, cost log, model pref)");
  console.error("  --dry-run     show what would be removed; touch nothing");
  console.error("  --yes         skip confirmation prompt");
  console.error("");
  console.error("Not removed automatically:");
  console.error("  data-uiprobe=\"...\" attributes in your source — uninstall prints a count + grep snippet");
  console.error("  the global `slider` command — run: npm uninstall -g slider");
}

async function planRemovals(cwd: string): Promise<{
  rootDir: string;
  removals: Removal[];
  agentsMdSafe: boolean;
  agentsMdExists: boolean;
  taggedFileCount: number;
  sourceRoot: string;
}> {
  const { config, rootDir } = await loadProjectConfig(cwd);

  const removals: Removal[] = [];

  const configPath = path.join(rootDir, "slider.config.json");
  if (existsSync(configPath)) {
    removals.push({ rel: "slider.config.json", abs: configPath, reason: "root config" });
  }

  if (config.deck) {
    const deckRoot = resolveAgainstRoot(rootDir, config.decks_root) ?? defaultDeckRoot();
    const deckDir = path.join(deckRoot, config.deck);
    if (existsSync(deckDir)) {
      removals.push({
        rel: path.relative(rootDir, deckDir),
        abs: deckDir,
        reason: "deck directory (slides, scenarios, ack list)",
      });
    }
  }

  if (config.recipe) {
    const recipeRoot = resolveAgainstRoot(rootDir, config.recipes_root) ?? defaultRecipeRoot();
    const recipeDir = path.join(recipeRoot, config.recipe);
    if (existsSync(recipeDir)) {
      removals.push({
        rel: path.relative(rootDir, recipeDir),
        abs: recipeDir,
        reason: "recipe directory",
      });
    }
  }

  const runArtifactsDir = path.join(rootDir, ".slider");
  if (existsSync(runArtifactsDir)) {
    removals.push({
      rel: ".slider",
      abs: runArtifactsDir,
      reason: "run artifacts (screenshots, reports, traces)",
    });
  }

  const claudeSkillDir = path.join(rootDir, ".claude", "skills", "slider");
  if (existsSync(claudeSkillDir)) {
    removals.push({
      rel: path.join(".claude", "skills", "slider"),
      abs: claudeSkillDir,
      reason: "Claude Code skill",
    });
  }

  const agentsMdPath = path.join(rootDir, "AGENTS.md");
  const agentsMdExists = existsSync(agentsMdPath);
  let agentsMdSafe = false;
  if (agentsMdExists) {
    const existing = (await readFile(agentsMdPath, "utf-8")).trim();
    agentsMdSafe = existing === AGENT_SKILL_BODY.trim();
    if (agentsMdSafe) {
      removals.push({
        rel: "AGENTS.md",
        abs: agentsMdPath,
        reason: "agent skill (matches the file slider init wrote)",
      });
    }
  }

  const sourceRoot = config.source_root ?? "app";
  const sourceAbs = path.resolve(rootDir, sourceRoot);
  let taggedFileCount = 0;
  if (existsSync(sourceAbs)) {
    const surfaces = await scanSourceForSurfaces([sourceAbs]);
    const filesWithTags = new Set<string>();
    for (const surface of surfaces) {
      for (const file of surface.files) filesWithTags.add(file);
    }
    taggedFileCount = filesWithTags.size;
  }

  return { rootDir, removals, agentsMdSafe, agentsMdExists, taggedFileCount, sourceRoot };
}

async function planUserHome(): Promise<Removal[]> {
  const homeDir = path.join(os.homedir(), ".slider");
  if (!existsSync(homeDir)) return [];
  const entries = await readdir(homeDir);
  return [
    {
      rel: "~/.slider",
      abs: homeDir,
      reason: `user-level files (${entries.length} entr${entries.length === 1 ? "y" : "ies"}: ${entries.join(", ")})`,
    },
  ];
}

async function confirm(prompt: string): Promise<boolean> {
  if (!stdin.isTTY) {
    console.error("(non-tty stdin — refusing to delete without --yes)");
    return false;
  }
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    const answer = (await rl.question(`${prompt} [y/N]: `)).trim().toLowerCase();
    return answer === "y" || answer === "yes";
  } finally {
    rl.close();
  }
}

export async function uninstallCommand(args: string[]): Promise<void> {
  if (hasFlag(args, "--help") || hasFlag(args, "-h")) {
    usage();
    return;
  }

  const cwd = process.cwd();
  const dryRun = hasFlag(args, "--dry-run");
  const yes = hasFlag(args, "--yes");
  const includeUser = hasFlag(args, "--user");

  const plan = await planRemovals(cwd);
  const userRemovals = includeUser ? await planUserHome() : [];
  const allRemovals = [...plan.removals, ...userRemovals];

  console.log("slider uninstall — removal plan");
  console.log(`  rootDir: ${plan.rootDir}`);
  console.log("");

  if (allRemovals.length === 0) {
    console.log("Nothing to remove. (No slider files detected here.)");
    if (plan.agentsMdExists && !plan.agentsMdSafe) {
      console.log("");
      console.log("Note: AGENTS.md exists but is not the file slider init wrote.");
      console.log("      Drop the `# slider — UI debugger` section manually if you added it.");
    }
    return;
  }

  console.log("Will remove:");
  for (const removal of allRemovals) {
    console.log(`  [rm]  ${removal.rel}   — ${removal.reason}`);
  }
  console.log("");

  if (plan.agentsMdExists && !plan.agentsMdSafe) {
    console.log("Note: AGENTS.md exists but its content has been edited (or pre-dates slider).");
    console.log("      Leaving it alone. Drop the `# slider — UI debugger` section manually if needed.");
    console.log("");
  }

  if (plan.taggedFileCount > 0) {
    console.log(`Note: ${plan.taggedFileCount} file${plan.taggedFileCount === 1 ? "" : "s"} under ${plan.sourceRoot}/ still contain data-uiprobe="..." attributes.`);
    console.log("      Slider does not edit your source. Find them with:");
    console.log(`        grep -rl 'data-uiprobe=' ${plan.sourceRoot}/`);
    console.log("");
  }

  if (!includeUser) {
    console.log("User-level config at ~/.slider/ is preserved (use --user to remove it too).");
    console.log("");
  }

  console.log("Globally installed slider command is preserved.");
  console.log("To remove: npm uninstall -g slider");
  console.log("");

  if (dryRun) {
    console.log("(dry-run — nothing was deleted)");
    return;
  }

  if (!yes) {
    const ok = await confirm(`Proceed with deletion of ${allRemovals.length} item${allRemovals.length === 1 ? "" : "s"}?`);
    if (!ok) {
      console.log("Aborted.");
      return;
    }
  }

  for (const removal of allRemovals) {
    await rm(removal.abs, { recursive: true, force: true });
    console.log(`  removed   ${removal.rel}`);
  }

  console.log("");
  console.log("Done.");
}
