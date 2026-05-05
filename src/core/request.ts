import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import type { RecentChange, ReviewRequest, ReviewScope } from "../models.js";
import type { Recipe } from "../recipes/contract.js";
import { scanFilesForSurfaces } from "../recipes/scanner.js";

const execFileAsync = promisify(execFile);

export interface RawReviewArgs {
  target: string | null;
  journey: string | null;
  focus: string[] | null;
  deckId: string | null;
  recipeId: string | null;
  sessionFocus: string[];
  outputDir: string | null;
  viewportMode: string;
  changeSummaryFlag: string | null;
  sinceRef: string | null;
  modelFlag: string | null;
  headed: boolean;
  interactive: boolean;
  scopeFiles: string[];
  scopeSurfaces: string[];
  positional: string[];
}

export interface ResolveOptions {
  deckId: string;
  recipeId: string;
  cwd: string;
}

function takeFlag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1 || index === args.length - 1) {
    return undefined;
  }
  return args[index + 1];
}

function collectMulti(args: string[], name: string): string[] {
  const collected: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === name && i + 1 < args.length) {
      const value = args[i + 1];
      if (value && !value.startsWith("--")) {
        collected.push(value.trim());
      }
    }
  }
  return collected.filter(Boolean);
}

function collectPositional(args: string[]): string[] {
  const positional: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg.startsWith("--")) {
      const next = args[i + 1];
      if (!arg.includes("=") && next !== undefined && !next.startsWith("--")) {
        i += 1;
      }
      continue;
    }
    positional.push(arg);
  }
  return positional;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

export function parseReviewArgs(args: string[]): RawReviewArgs {
  const focusFlag = takeFlag(args, "--focus");
  const focus = focusFlag
    ? focusFlag.split(",").map((item) => item.trim()).filter(Boolean)
    : null;

  // --interactive implies --headed (you can't answer prompts on an invisible browser).
  const interactive = hasFlag(args, "--interactive");
  const headed = interactive || hasFlag(args, "--headed");

  const filesFlag = takeFlag(args, "--files");
  const scopeFiles = filesFlag
    ? filesFlag.split(",").map((entry) => entry.trim()).filter(Boolean)
    : [];

  // Mobile evaluation is opt-in (default: desktop only — half the wall-clock).
  // Triggers: --mobile flag, or explicit --viewport-mode desktop_and_mobile|mobile_only.
  const explicitMode = takeFlag(args, "--viewport-mode");
  const wantMobile = hasFlag(args, "--mobile");
  let viewportMode: string;
  if (explicitMode) {
    viewportMode = explicitMode;
  } else if (wantMobile) {
    viewportMode = "desktop_and_mobile";
  } else {
    viewportMode = "desktop";
  }

  return {
    target: takeFlag(args, "--target") ?? null,
    journey: takeFlag(args, "--journey") ?? null,
    focus,
    deckId: takeFlag(args, "--deck") ?? null,
    recipeId: takeFlag(args, "--recipe") ?? null,
    sessionFocus: collectMulti(args, "--session-focus"),
    outputDir: takeFlag(args, "--output") ?? null,
    viewportMode,
    changeSummaryFlag: takeFlag(args, "--change-summary") ?? null,
    sinceRef: takeFlag(args, "--since") ?? null,
    modelFlag: takeFlag(args, "--model") ?? null,
    headed,
    interactive,
    scopeFiles,
    scopeSurfaces: collectMulti(args, "--surface"),
    positional: collectPositional(args),
  };
}

async function resolveSinceRef(ref: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("git", ["log", `${ref}..HEAD`, "--pretty=%s"], {
      cwd: process.cwd(),
    });
    const subjects = stdout.split("\n").map((line) => line.trim()).filter(Boolean);
    if (subjects.length === 0) {
      return null;
    }
    return subjects.join("; ");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[slider] --since ${ref} failed: ${message}`);
    return null;
  }
}

function defaultJourney(recipe: Recipe): string {
  const keys = Object.keys(recipe.journeys);
  if (keys.length === 0) {
    throw new Error(`recipe '${recipe.recipe_id}' declares no journeys; pass --journey or add one`);
  }
  if (keys.length === 1) {
    return keys[0];
  }
  throw new Error(
    `recipe '${recipe.recipe_id}' has multiple journeys (${keys.join(", ")}); pass --journey <name>`,
  );
}

function defaultFocus(recipe: Recipe): string[] {
  const set = new Set<string>();
  for (const check of recipe.checks) {
    for (const f of check.focus) set.add(f);
  }
  if (set.size === 0) {
    return ["modal", "upload", "mobile", "visual"];
  }
  return [...set];
}

function resolveLocalTargetPath(target: string, cwd: string): string | null {
  const cleaned = target.startsWith("/") ? target.slice(1) : target;
  const candidates = [
    path.resolve(cwd, "test-site", cleaned),
    path.resolve(cwd, cleaned),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return `file://${candidate}`;
    }
  }
  return null;
}

function looksLikeHostPort(value: string): boolean {
  // localhost, 127.0.0.1, foo.test, bar:3000 — anything that has a port or is "localhost"
  return /^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/.test(value) || /^[a-z0-9.-]+:\d+(\/.*)?$/i.test(value);
}

function defaultTarget(recipe: Recipe, cwd: string): string {
  const declared = recipe.targets[0];
  if (!declared) {
    throw new Error(
      `recipe '${recipe.recipe_id}' has no targets; pass --target <url|path>`,
    );
  }
  if (/^https?:\/\//.test(declared) || declared.startsWith("file://")) {
    return declared;
  }
  if (looksLikeHostPort(declared)) {
    return `http://${declared}`;
  }
  const resolved = resolveLocalTargetPath(declared, cwd);
  if (resolved) {
    return resolved;
  }
  throw new Error(
    `recipe '${recipe.recipe_id}' targets '${declared}' but no matching file exists relative to ${cwd} or ${cwd}/test-site/. If '${declared}' is a URL, prefix it with http:// or https://. Otherwise pass --target.`,
  );
}

function resolveTarget(raw: RawReviewArgs, recipe: Recipe, cwd: string): string {
  if (!raw.target) {
    return defaultTarget(recipe, cwd);
  }
  const value = raw.target;
  if (/^https?:\/\//.test(value) || value.startsWith("file://")) {
    return value;
  }
  const resolved = resolveLocalTargetPath(value, cwd);
  if (resolved) {
    return resolved;
  }
  if (path.isAbsolute(value) && existsSync(value)) {
    return `file://${value}`;
  }
  throw new Error(`--target '${value}' could not be resolved to a URL or existing file`);
}

export async function resolveReviewRequest(
  raw: RawReviewArgs,
  recipe: Recipe,
  opts: ResolveOptions,
): Promise<ReviewRequest> {
  const journey = raw.journey ?? defaultJourney(recipe);
  const focus = raw.focus ?? defaultFocus(recipe);
  const target = resolveTarget(raw, recipe, opts.cwd);
  const outputDir =
    raw.outputDir ?? path.resolve(opts.cwd, ".slider", "runs", "latest");

  let recentChange: RecentChange = { summary: null, source: null };
  if (raw.changeSummaryFlag && raw.changeSummaryFlag.trim()) {
    recentChange = { summary: raw.changeSummaryFlag.trim(), source: "cli" };
  } else if (raw.sinceRef) {
    const summary = await resolveSinceRef(raw.sinceRef);
    if (summary) {
      recentChange = { summary, source: "git" };
    }
  }

  const scope = await resolveScope(raw, opts.cwd);

  return {
    target,
    journey,
    focus,
    deckId: opts.deckId,
    recipeId: opts.recipeId,
    sessionFocus: raw.sessionFocus,
    outputDir,
    viewportMode: raw.viewportMode,
    recentChange,
    modelFlag: raw.modelFlag,
    headed: raw.headed,
    interactive: raw.interactive,
    scope,
  };
}

async function resolveScope(raw: RawReviewArgs, cwd: string): Promise<ReviewScope | null> {
  if (raw.scopeFiles.length === 0 && raw.scopeSurfaces.length === 0) {
    return null;
  }
  const surfaceSet = new Set<string>(raw.scopeSurfaces);
  const resolvedFiles: string[] = [];
  if (raw.scopeFiles.length > 0) {
    const absolute = raw.scopeFiles.map((file) => path.resolve(cwd, file));
    const discovered = await scanFilesForSurfaces(absolute);
    for (const item of discovered) {
      surfaceSet.add(item.name);
    }
    resolvedFiles.push(...absolute);
  }
  return {
    surfaces: [...surfaceSet].sort(),
    sourceFiles: resolvedFiles,
    explicitSurfaces: [...raw.scopeSurfaces],
  };
}
