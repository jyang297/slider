import { writeFile } from "node:fs/promises";
import path from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";

import type { ActiveDeckContext, SlideDefinition } from "../models.js";
import type { Recipe } from "../recipes/contract.js";

const PROMPT_DISABLED_ENV = "UIPROBE_NO_PROMPT";
const RULE = "─".repeat(64);

function promptDisabled(): boolean {
  if (!stdin.isTTY) return true;
  const flag = process.env[PROMPT_DISABLED_ENV];
  return flag === "1" || flag === "true";
}

async function ask(prompt: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return await rl.question(prompt);
  } finally {
    rl.close();
  }
}

function printBlock(lines: string[]): void {
  for (const line of lines) {
    stdout.write(`${line}\n`);
  }
}

export function deckSlideHasGuidance(deck: ActiveDeckContext): boolean {
  return (
    deck.global_guidance.length > 0 ||
    deck.speaker_notes.length > 0 ||
    deck.session_focus.length > 0 ||
    deck.special_checks.length > 0
  );
}

async function loadSlides(slidesPath: string): Promise<SlideDefinition[]> {
  const { readFile } = await import("node:fs/promises");
  const content = await readFile(slidesPath, "utf-8");
  return JSON.parse(content) as SlideDefinition[];
}

export async function appendSlideSpeakerNote(args: {
  deckRoot: string;
  deckId: string;
  slideId: string;
  note: string;
}): Promise<void> {
  const slidesPath = path.join(args.deckRoot, args.deckId, "slides.json");
  const slides = await loadSlides(slidesPath);
  const target = slides.find((slide) => slide.slide_id === args.slideId);
  if (!target) {
    throw new Error(`slide '${args.slideId}' not found in deck '${args.deckId}'`);
  }
  target.speaker_notes = [...target.speaker_notes, args.note];
  await writeFile(slidesPath, `${JSON.stringify(slides, null, 2)}\n`, "utf-8");
}

function describeSurface(name: string, recipe: Recipe): string {
  const modal = recipe.tracked_modals.find((entry) => entry.name === name);
  if (modal) {
    const sel = recipe.selectors[modal.selector]?.[0] ?? modal.selector;
    return `modal — ${sel}`;
  }
  const bbox = recipe.tracked_bboxes.find((entry) => entry.name === name);
  if (bbox) {
    const sel = recipe.selectors[bbox.selector]?.[0] ?? bbox.selector;
    return `tracked element — ${sel}`;
  }
  return "focus area";
}

export async function maybePromptForNewSurfaces(args: {
  deck: ActiveDeckContext;
  deckRoot: string;
  newSurfaces: string[];
  recipe: Recipe;
  target: string;
}): Promise<{ savedNote: string | null; skipped: boolean }> {
  if (args.newSurfaces.length === 0) {
    return { savedNote: null, skipped: false };
  }
  if (promptDisabled()) {
    return { savedNote: null, skipped: true };
  }

  const longest = Math.max(...args.newSurfaces.map((name) => name.length));
  const surfaceLines = args.newSurfaces.map((name) => {
    const padded = name.padEnd(longest, " ");
    return `   ${padded}  ${describeSurface(name, args.recipe)}`;
  });

  printBlock([
    "",
    RULE,
    `[uiprobe] New surfaces in recipe '${args.recipe.recipe_id}' that the`,
    `          deck '${args.deck.deck_id}' / slide '${args.deck.slide_id}' has no note about:`,
    "",
    ...surfaceLines,
    "",
    " These names come from the recipe's tracked_modals, tracked_bboxes, and",
    " check.focus list. Open the page, glance at each one, and write a short",
    " sentence covering whichever ones you care about — it'll be appended to",
    ` the slide's speaker_notes (decks/${args.deck.deck_id}/slides.json).`,
    "",
    " Examples:",
    `   "Working composer modal opens; broken trigger should not."`,
    `   "Hero heading must stay inside the readable column."`,
    "",
    ` Page being probed: ${args.target}`,
    RULE,
  ]);

  const answer = await ask(" Note (Enter to skip): ");
  const trimmed = answer.trim();
  if (!trimmed) {
    return { savedNote: null, skipped: true };
  }
  await appendSlideSpeakerNote({
    deckRoot: args.deckRoot,
    deckId: args.deck.deck_id,
    slideId: args.deck.slide_id,
    note: trimmed,
  });
  args.deck.speaker_notes = [...args.deck.speaker_notes, trimmed];
  return { savedNote: trimmed, skipped: false };
}

export async function maybePromptForGuidance(args: {
  deck: ActiveDeckContext;
  deckRoot: string;
  target: string;
}): Promise<{ savedNote: string | null; skipped: boolean }> {
  if (deckSlideHasGuidance(args.deck)) {
    return { savedNote: null, skipped: false };
  }
  if (promptDisabled()) {
    return { savedNote: null, skipped: true };
  }

  printBlock([
    "",
    RULE,
    "[uiprobe] No guidance found for this slide.",
    "",
    ` Deck:   ${args.deck.deck_id}`,
    ` Slide:  ${args.deck.slide_id}  (${args.deck.surface_type})`,
    ` Page:   ${args.target}`,
    "",
    " Guidance is a short sentence telling the debugger what to care",
    " about on this surface. It's added to the agent's prompt as",
    " 'speaker notes' for this slide, so the agent's findings stay",
    " grounded in what *you* know matters.",
    "",
    " Examples:",
    `   "Watch the heading position and the broken modal trigger."`,
    `   "Submit must stay disabled while the upload spinner shows."`,
    `   "On mobile, the bottom action bar must not show under modals."`,
    "",
    ` Saved to: decks/${args.deck.deck_id}/slides.json (speaker_notes for '${args.deck.slide_id}').`,
    RULE,
  ]);

  const answer = await ask(" Guidance (Enter to skip): ");
  const trimmed = answer.trim();
  if (!trimmed) {
    return { savedNote: null, skipped: true };
  }
  await appendSlideSpeakerNote({
    deckRoot: args.deckRoot,
    deckId: args.deck.deck_id,
    slideId: args.deck.slide_id,
    note: trimmed,
  });
  args.deck.speaker_notes = [...args.deck.speaker_notes, trimmed];
  return { savedNote: trimmed, skipped: false };
}
