import path from "node:path";

import { resolveApiKey, resolveModelSelection } from "../config/store.js";
import { createRun } from "../core/run.js";
import { parseReviewRequest } from "../core/request.js";
import { defaultDeckRoot, loadDeckContext } from "../decks/store.js";
import { defaultRecipeRoot, loadRecipe } from "../recipes/store.js";
import { writeRunOutputs } from "../report/write.js";

export async function reviewCommand(args: string[]): Promise<void> {
  const request = await parseReviewRequest(args);
  const inPackageDir = process.cwd().endsWith("ui-probe");
  const deckRoot = inPackageDir ? path.resolve(process.cwd(), "decks") : defaultDeckRoot();
  const recipeRoot = inPackageDir ? path.resolve(process.cwd(), "recipes") : defaultRecipeRoot();

  const deckContext = await loadDeckContext(
    deckRoot,
    request.deckId,
    request.target,
    request.journey,
    request.focus,
    request.sessionFocus,
  );
  const recipe = await loadRecipe(recipeRoot, request.recipeId);

  const model = await resolveModelSelection(request.modelFlag);
  const key = await resolveApiKey(model.provider);

  const { bundle, calls, activeModel, vlmSkipReason } = await createRun({
    request,
    activeDeck: deckContext,
    recipe,
    model,
    apiKey: key?.key ?? null,
  });
  const outputs = await writeRunOutputs(bundle, calls, request.outputDir);

  console.log(`uiprobe run created: ${bundle.run.run_id}`);
  console.log(`model: ${activeModel.provider}:${activeModel.model} (source: ${activeModel.source})`);
  if (vlmSkipReason) {
    console.log(`vlm: skipped — ${vlmSkipReason}`);
  }
  console.log(`report.json: ${outputs.reportJson}`);
  console.log(`report.md: ${outputs.reportMd}`);
  console.log(`artifacts/index.json: ${outputs.indexJson}`);
}
