import { appendFile } from "node:fs/promises";
import path from "node:path";

import { loadProjectConfig, resolveAgainstRoot } from "../config/project.js";
import { resolveApiKey, resolveModelSelection } from "../config/store.js";
import { resolveDeckId, resolveRecipeId } from "../core/discovery.js";
import { parseReviewArgs, resolveReviewRequest } from "../core/request.js";
import { createRun } from "../core/run.js";
import { maybePromptForGuidance, maybePromptForNewSurfaces } from "../decks/prompt.js";
import { defaultDeckRoot, loadDeckContext } from "../decks/store.js";
import {
  currentSurfaceNames,
  loadKnownSurfaces,
  newSurfacesAgainst,
  saveKnownSurfaces,
} from "../decks/surfaces.js";
import { defaultRecipeRoot, loadRecipe } from "../recipes/store.js";
import { writeRunOutputs } from "../report/write.js";

export async function reviewCommand(args: string[]): Promise<void> {
  const raw = parseReviewArgs(args);
  const cwd = process.cwd();
  const { config, configPath, rootDir, dotenv } = await loadProjectConfig(cwd);
  if (configPath) {
    console.log(`[uiprobe] using config: ${path.relative(cwd, configPath) || configPath}`);
  }
  if (dotenv.loadedFiles.length > 0) {
    console.log(
      `[uiprobe] dotenv: loaded ${dotenv.entriesLoaded} entries from ${dotenv.loadedFiles.map((file) => path.relative(cwd, file) || file).join(", ")}`,
    );
  }

  const inPackageDir = rootDir.endsWith("ui-probe");
  const deckRoot =
    resolveAgainstRoot(rootDir, config.decks_root) ??
    (inPackageDir ? path.resolve(rootDir, "decks") : defaultDeckRoot());
  const recipeRoot =
    resolveAgainstRoot(rootDir, config.recipes_root) ??
    (inPackageDir ? path.resolve(rootDir, "recipes") : defaultRecipeRoot());

  const positionalDeck = raw.positional[0] ?? null;
  const merged = {
    ...raw,
    deckId: raw.deckId ?? positionalDeck ?? config.deck ?? null,
    // When the user picks a deck via positional, the matching recipe is the
    // intended default — config.recipe only applies when no deck was named.
    recipeId: raw.recipeId ?? (positionalDeck ? null : config.recipe ?? null),
  };

  const deckId = await resolveDeckId(merged, deckRoot);
  const recipeId = await resolveRecipeId(merged, recipeRoot, deckId);

  const recipe = await loadRecipe(recipeRoot, recipeId, { cwd: rootDir });
  const request = await resolveReviewRequest(merged, recipe, { deckId, recipeId, cwd: rootDir });

  const deckContext = await loadDeckContext(
    deckRoot,
    request.deckId,
    request.target,
    request.journey,
    request.focus,
    request.sessionFocus,
  );

  const guidancePrompt = await maybePromptForGuidance({
    deck: deckContext,
    deckRoot,
    target: request.target,
  });
  if (guidancePrompt.savedNote) {
    console.log(`[uiprobe] saved guidance to deck '${deckContext.deck_id}' / slide '${deckContext.slide_id}'.`);
  }

  const surfaceNames = currentSurfaceNames(recipe);
  const knownSurfaces = await loadKnownSurfaces(deckRoot, deckContext.deck_id);
  const newSurfaces = newSurfacesAgainst(knownSurfaces, surfaceNames);

  // Interactive mode lets the in-page overlay collect per-surface notes during
  // the run. Doing the terminal-prompt + bulk-ack here would silently consume
  // all the new surfaces before Playwright even launches, leaving the in-page
  // overlay with nothing to prompt for.
  let surfacePrompt: { skipped: boolean; savedNote: string | null } = { skipped: false, savedNote: null };
  if (!request.interactive) {
    surfacePrompt = await maybePromptForNewSurfaces({
      deck: deckContext,
      deckRoot,
      newSurfaces,
      recipe,
      target: request.target,
    });
    if (surfacePrompt.savedNote) {
      console.log(`[uiprobe] saved surface note to deck '${deckContext.deck_id}' / slide '${deckContext.slide_id}'.`);
    }
    if (newSurfaces.length > 0) {
      await saveKnownSurfaces(deckRoot, deckContext.deck_id, surfaceNames);
    }
  }

  const model = await resolveModelSelection(request.modelFlag);
  const key = await resolveApiKey(model.provider);

  const { bundle, calls, activeModel, vlmSkipReason } = await createRun({
    request,
    activeDeck: deckContext,
    recipe,
    model,
    apiKey: key?.key ?? null,
    deckRoot,
  });
  const outputs = await writeRunOutputs(bundle, calls, request.outputDir);

  if (surfacePrompt.skipped && newSurfaces.length > 0) {
    const lines = [
      "",
      "## 🆕 Surfaces without guidance",
      "",
      `These appeared in recipe '${recipe.recipe_id}' but the deck has no note describing them.`,
      "",
      ...newSurfaces.map((name) => `- \`${name}\``),
      "",
      `Add notes via deck '${deckContext.deck_id}' / slide '${deckContext.slide_id}' or rerun and answer the prompt.`,
      "",
    ];
    await appendFile(outputs.reportMd, lines.join("\n"));
  }

  console.log(`uiprobe run created: ${bundle.run.run_id}`);
  console.log(`deck: ${deckId}  recipe: ${recipeId}  journey: ${request.journey}`);
  console.log(`target: ${request.target}`);
  console.log(`focus: ${request.focus.join(", ")}`);
  if (request.scope) {
    if (request.scope.surfaces.length === 0) {
      console.log(
        `scope: empty — no surfaces resolved from --files/--surface; everything still ran. Pass --files <existing.tsx> with data-uiprobe attrs.`,
      );
    } else {
      const sources: string[] = [];
      if (request.scope.sourceFiles.length > 0) {
        sources.push(`files=${request.scope.sourceFiles.map((f) => path.relative(cwd, f)).join(",")}`);
      }
      if (request.scope.explicitSurfaces.length > 0) {
        sources.push(`--surface=${request.scope.explicitSurfaces.join(",")}`);
      }
      console.log(`scope: ${request.scope.surfaces.join(", ")}  (from ${sources.join("; ")})`);
    }
  }
  console.log(`model: ${activeModel.provider}:${activeModel.model} (source: ${activeModel.source})`);
  if (vlmSkipReason) {
    console.log(`vlm: skipped — ${vlmSkipReason}`);
  }
  console.log(`report.json: ${outputs.reportJson}`);
  console.log(`report.md: ${outputs.reportMd}`);
  console.log(`artifacts/index.json: ${outputs.indexJson}`);
}
