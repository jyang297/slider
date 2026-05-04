import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";

import type { ScenarioPlan } from "./contract.js";

const SUPPORTED_VERSIONS = new Set<ScenarioPlan["scenario_version"]>(["1"]);
const SCENARIO_EXT = ".md";

export function scenariosDirFor(deckRoot: string, deckId: string): string {
  return path.join(deckRoot, deckId, "scenarios");
}

export function scenarioPathFor(deckRoot: string, deckId: string, scenarioId: string): string {
  return path.join(scenariosDirFor(deckRoot, deckId), `${scenarioId}${SCENARIO_EXT}`);
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "scenario";
}

export function validatePlan(value: unknown): ScenarioPlan {
  if (!value || typeof value !== "object") throw new Error("scenario plan must be an object");
  const plan = value as Partial<ScenarioPlan>;
  if (typeof plan.scenario_id !== "string" || !plan.scenario_id.trim()) {
    throw new Error("scenario plan: 'scenario_id' is required");
  }
  if (!plan.scenario_version || !SUPPORTED_VERSIONS.has(plan.scenario_version)) {
    throw new Error(
      `scenario plan: unsupported scenario_version (got ${String(plan.scenario_version)}); supported: ${[...SUPPORTED_VERSIONS].join(", ")}`,
    );
  }
  if (typeof plan.query !== "string") {
    throw new Error("scenario plan: 'query' is required");
  }
  if (!Array.isArray(plan.steps)) {
    throw new Error("scenario plan: 'steps' must be an array");
  }
  return plan as ScenarioPlan;
}

const FRONTMATTER_RE = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n([\s\S]*))?$/;

export function extractBody(raw: string): string {
  const match = raw.match(FRONTMATTER_RE);
  return (match?.[2] ?? "").trim();
}

export async function loadScenario(
  deckRoot: string,
  deckId: string,
  scenarioId: string,
): Promise<ScenarioPlan> {
  const filePath = scenarioPathFor(deckRoot, deckId, scenarioId);
  if (!existsSync(filePath)) {
    throw new Error(`scenario not found: ${filePath}. List with: uiprobe ask --list`);
  }
  const { parseSkill } = await import("./skill.js");
  const raw = await readFile(filePath, "utf-8");
  return parseSkill(raw).plan;
}

export async function loadScenarioRaw(
  deckRoot: string,
  deckId: string,
  scenarioId: string,
): Promise<string> {
  const filePath = scenarioPathFor(deckRoot, deckId, scenarioId);
  if (!existsSync(filePath)) {
    throw new Error(`scenario not found: ${filePath}`);
  }
  return readFile(filePath, "utf-8");
}

export async function saveScenario(
  deckRoot: string,
  deckId: string,
  plan: ScenarioPlan,
): Promise<string> {
  const dir = scenariosDirFor(deckRoot, deckId);
  await mkdir(dir, { recursive: true });
  const filePath = scenarioPathFor(deckRoot, deckId, plan.scenario_id);
  const { formatSkill } = await import("./skill.js");
  // Preserve any existing body so a human's hand-written notes survive a
  // programmatic update of the frontmatter.
  let existingBody: string | undefined;
  if (existsSync(filePath)) {
    try {
      existingBody = extractBody(await readFile(filePath, "utf-8"));
    } catch {
      // unparseable existing file — overwrite with the default body
    }
  }
  await writeFile(filePath, formatSkill(plan, existingBody), "utf-8");
  return filePath;
}

export async function saveScenarioRaw(
  deckRoot: string,
  deckId: string,
  scenarioId: string,
  rawMarkdown: string,
): Promise<string> {
  // Validate before writing — refuse if frontmatter doesn't parse to a plan.
  const { parseSkill } = await import("./skill.js");
  const parsed = parseSkill(rawMarkdown);
  if (parsed.plan.scenario_id !== scenarioId) {
    throw new Error(
      `scenario_id mismatch: file '${scenarioId}.md' contains plan with id '${parsed.plan.scenario_id}'`,
    );
  }
  const dir = scenariosDirFor(deckRoot, deckId);
  await mkdir(dir, { recursive: true });
  const filePath = scenarioPathFor(deckRoot, deckId, scenarioId);
  await writeFile(filePath, rawMarkdown, "utf-8");
  return filePath;
}

export async function deleteScenario(
  deckRoot: string,
  deckId: string,
  scenarioId: string,
): Promise<boolean> {
  const filePath = scenarioPathFor(deckRoot, deckId, scenarioId);
  if (!existsSync(filePath)) return false;
  await unlink(filePath);
  return true;
}

export async function listScenarios(deckRoot: string, deckId: string): Promise<string[]> {
  const dir = scenariosDirFor(deckRoot, deckId);
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(SCENARIO_EXT))
    .map((entry) => entry.name.slice(0, -SCENARIO_EXT.length))
    .sort();
}
