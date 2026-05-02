import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import type { Recipe } from "../recipes/contract.js";

const FILE_NAME = ".known-surfaces.json";

interface KnownFile {
  acknowledged: string[];
}

function knownFilePath(deckRoot: string, deckId: string): string {
  return path.join(deckRoot, deckId, FILE_NAME);
}

export function currentSurfaceNames(recipe: Recipe): string[] {
  const names = new Set<string>();
  for (const modal of recipe.tracked_modals) names.add(modal.name);
  for (const bbox of recipe.tracked_bboxes) names.add(bbox.name);
  for (const check of recipe.checks) {
    for (const focus of check.focus) names.add(focus);
  }
  return [...names].sort();
}

async function loadKnownFile(filePath: string): Promise<KnownFile> {
  if (!existsSync(filePath)) {
    return { acknowledged: [] };
  }
  try {
    const raw = await readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw) as Partial<KnownFile>;
    return { acknowledged: parsed.acknowledged ?? [] };
  } catch {
    return { acknowledged: [] };
  }
}

export async function loadKnownSurfaces(deckRoot: string, deckId: string): Promise<string[]> {
  const file = await loadKnownFile(knownFilePath(deckRoot, deckId));
  return file.acknowledged;
}

export async function saveKnownSurfaces(
  deckRoot: string,
  deckId: string,
  names: string[],
): Promise<void> {
  const filePath = knownFilePath(deckRoot, deckId);
  const sorted = [...new Set(names)].sort();
  await writeFile(filePath, `${JSON.stringify({ acknowledged: sorted }, null, 2)}\n`, "utf-8");
}

export function newSurfacesAgainst(known: string[], current: string[]): string[] {
  const set = new Set(known);
  return current.filter((name) => !set.has(name));
}
