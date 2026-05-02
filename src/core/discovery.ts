import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

import type { RawReviewArgs } from "./request.js";

async function listChildDirs(root: string): Promise<string[]> {
  if (!existsSync(root)) return [];
  const entries = await readdir(root, { withFileTypes: true });
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

export async function resolveDeckId(raw: RawReviewArgs, deckRoot: string): Promise<string> {
  const explicit = raw.deckId ?? raw.positional[0] ?? null;
  if (explicit) {
    const dir = path.join(deckRoot, explicit);
    if (!existsSync(dir)) {
      const available = await listChildDirs(deckRoot);
      const hint = available.length ? ` available: ${available.join(", ")}` : "";
      throw new Error(`deck '${explicit}' not found in ${deckRoot}.${hint}`);
    }
    return explicit;
  }

  const dirs = await listChildDirs(deckRoot);
  if (dirs.length === 0) {
    throw new Error(`no decks found in ${deckRoot}; pass --deck <id> or scaffold a deck`);
  }
  if (dirs.length === 1) {
    console.log(`[uiprobe] using only deck: ${dirs[0]}`);
    return dirs[0];
  }
  throw new Error(
    `multiple decks available; pass <deck-id> or --deck <id>. Available: ${dirs.join(", ")}`,
  );
}

export async function resolveRecipeId(
  raw: RawReviewArgs,
  recipeRoot: string,
  deckId: string,
): Promise<string> {
  if (raw.recipeId) {
    if (!existsSync(path.join(recipeRoot, raw.recipeId))) {
      const available = await listChildDirs(recipeRoot);
      throw new Error(
        `recipe '${raw.recipeId}' not found in ${recipeRoot}. Available: ${available.join(", ") || "(none)"}`,
      );
    }
    return raw.recipeId;
  }
  if (existsSync(path.join(recipeRoot, deckId))) {
    return deckId;
  }
  const dirs = await listChildDirs(recipeRoot);
  if (dirs.length === 1) {
    console.log(`[uiprobe] using only recipe: ${dirs[0]}`);
    return dirs[0];
  }
  if (dirs.length === 0) {
    throw new Error(`no recipes found in ${recipeRoot}; pass --recipe <id> or scaffold a recipe`);
  }
  throw new Error(
    `no recipe matches deck '${deckId}'; pass --recipe <id>. Available: ${dirs.join(", ")}`,
  );
}
