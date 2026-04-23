import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { Recipe } from "./contract.js";

const SUPPORTED_RECIPE_VERSIONS = new Set(["1"]);

export async function loadRecipe(recipeRoot: string, recipeId: string): Promise<Recipe> {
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
  return recipe;
}

export function defaultRecipeRoot(): string {
  const currentFile = fileURLToPath(import.meta.url);
  return path.resolve(path.dirname(currentFile), "..", "..", "recipes");
}
