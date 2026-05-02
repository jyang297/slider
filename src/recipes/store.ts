import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Recipe } from "./contract.js";
import { scanSourceForSurfaces, type DiscoveredSurface } from "./scanner.js";

const SUPPORTED_RECIPE_VERSIONS = new Set(["1"]);

export interface LoadRecipeOptions {
  cwd?: string;
}

function mergeDiscoveredIntoRecipe(recipe: Recipe, discovered: DiscoveredSurface[]): void {
  const deriveSelectors = recipe.source?.derive_selectors ?? true;
  const deriveBboxes = recipe.source?.derive_tracked_bboxes ?? true;
  const knownNames = new Set<string>([
    ...recipe.tracked_modals.map((entry) => entry.name),
    ...recipe.tracked_bboxes.map((entry) => entry.name),
  ]);
  for (const item of discovered) {
    if (knownNames.has(item.name)) continue;
    if (deriveSelectors && !recipe.selectors[item.name]) {
      recipe.selectors[item.name] = [`[data-uiprobe='${item.name}']`];
    }
    if (deriveBboxes) {
      recipe.tracked_bboxes.push({ name: item.name, selector: item.name });
    }
  }
}

export async function loadRecipe(
  recipeRoot: string,
  recipeId: string,
  options: LoadRecipeOptions = {},
): Promise<Recipe> {
  const filePath = path.join(recipeRoot, recipeId, "recipe.json");
  const content = await readFile(filePath, "utf-8");
  const recipe = JSON.parse(content) as Recipe;

  if (!SUPPORTED_RECIPE_VERSIONS.has(recipe.recipe_version)) {
    throw new Error(
      `unsupported recipe_version ${recipe.recipe_version} in ${filePath}; supported: ${[...SUPPORTED_RECIPE_VERSIONS].join(", ")}`,
    );
  }
  if (recipe.recipe_id !== recipeId) {
    throw new Error(
      `recipe_id mismatch: directory ${recipeId} contains recipe_id ${recipe.recipe_id}`,
    );
  }

  if (recipe.source?.scan?.length) {
    const cwd = options.cwd ?? process.cwd();
    const roots = recipe.source.scan.map((rel) => path.resolve(cwd, rel));
    const discovered = await scanSourceForSurfaces(roots);
    mergeDiscoveredIntoRecipe(recipe, discovered);
  }

  return recipe;
}

export function defaultRecipeRoot(): string {
  const currentFile = fileURLToPath(import.meta.url);
  return path.resolve(path.dirname(currentFile), "..", "..", "recipes");
}
