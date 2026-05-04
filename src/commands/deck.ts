import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { loadProjectConfig, resolveAgainstRoot } from "../config/project.js";
import { defaultDeckRoot } from "../decks/store.js";
import { saveKnownSurfaces } from "../decks/surfaces.js";
import { buildSlideTree } from "../decks/tree.js";
import type { SlideDefinition } from "../models.js";

function usage(): void {
  console.error("Usage:");
  console.error("  uiprobe deck reset [<deck-id>] [--surfaces-only|--notes-only] [--slide <slide-id>]");
  console.error("    Wipes guidance accumulated during interactive runs / annotate gallery.");
  console.error("");
  console.error("  uiprobe deck add-slide <slide-id> --route <pattern> [--title <name>] [--kind page|modal|panel]");
  console.error("    Append a slide to the active deck's slides.json.");
  console.error("");
  console.error("  uiprobe deck delete-slide <slide-id>");
  console.error("    Remove a slide.");
  console.error("");
  console.error("  uiprobe deck tree");
  console.error("    Print the slide hierarchy (URL-prefix inferred parent/child).");
  console.error("");
  console.error("  uiprobe deck list-slides");
  console.error("    Flat list of slides with notes / route / kind.");
  console.error("");
  console.error("Deck-level global_guidance in deck.json is never touched.");
}

function takeFlag(args: string[], name: string): string | null {
  const idx = args.indexOf(name);
  return idx !== -1 && idx < args.length - 1 ? args[idx + 1] : null;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

async function resetCommand(args: string[]): Promise<void> {
  const cwd = process.cwd();
  const { config, rootDir } = await loadProjectConfig(cwd);
  const inPackageDir = rootDir.endsWith("ui-probe");
  const deckRoot =
    resolveAgainstRoot(rootDir, config.decks_root) ??
    (inPackageDir ? path.resolve(rootDir, "decks") : defaultDeckRoot());

  const positional = args.find((arg) => !arg.startsWith("--")) ?? null;
  const deckId = positional ?? config.deck ?? null;
  if (!deckId) {
    console.error("uiprobe deck reset: missing deck id (and no 'deck' set in uiprobe.config.json)");
    usage();
    process.exitCode = 1;
    return;
  }

  const deckDir = path.join(deckRoot, deckId);
  if (!existsSync(deckDir)) {
    console.error(`deck not found: ${deckDir}`);
    process.exitCode = 1;
    return;
  }

  const surfacesOnly = hasFlag(args, "--surfaces-only");
  const notesOnly = hasFlag(args, "--notes-only");
  const slideId = takeFlag(args, "--slide");

  if (surfacesOnly && notesOnly) {
    console.error("--surfaces-only and --notes-only are mutually exclusive (omit both to clear both)");
    process.exitCode = 1;
    return;
  }
  if (surfacesOnly && slideId) {
    console.error("--slide only applies when clearing notes; omit --surfaces-only or --slide");
    process.exitCode = 1;
    return;
  }

  const clearSurfaces = !notesOnly;
  const clearNotes = !surfacesOnly;

  let surfacesCleared = false;
  const slidesCleared: string[] = [];
  let slidesScanned = 0;

  if (clearSurfaces) {
    const knownPath = path.join(deckDir, ".known-surfaces.json");
    if (existsSync(knownPath)) {
      await saveKnownSurfaces(deckRoot, deckId, []);
      surfacesCleared = true;
    }
  }

  if (clearNotes) {
    const slidesPath = path.join(deckDir, "slides.json");
    if (existsSync(slidesPath)) {
      const raw = await readFile(slidesPath, "utf-8");
      const slides = JSON.parse(raw) as SlideDefinition[];
      let changed = false;
      for (const slide of slides) {
        if (slideId && slide.slide_id !== slideId) continue;
        slidesScanned += 1;
        if (slide.speaker_notes.length > 0 || slide.special_checks.length > 0) {
          slide.speaker_notes = [];
          slide.special_checks = [];
          slidesCleared.push(slide.slide_id);
          changed = true;
        }
      }
      if (changed) {
        await writeFile(slidesPath, `${JSON.stringify(slides, null, 2)}\n`, "utf-8");
      }
    }
  }

  console.log(`uiprobe deck reset: ${deckId}`);
  if (clearSurfaces) {
    console.log(`  known surfaces:   ${surfacesCleared ? "cleared" : "(no file present)"}`);
  }
  if (clearNotes) {
    if (slideId && slidesScanned === 0) {
      console.log(`  slide notes:      slide '${slideId}' not found in deck`);
      process.exitCode = 1;
    } else if (slidesCleared.length === 0) {
      console.log(`  slide notes:      (nothing to clear${slideId ? ` for ${slideId}` : ""})`);
    } else {
      console.log(`  slide notes:      cleared for ${slidesCleared.join(", ")}`);
    }
  }
}

interface ResolvedDeckCtx {
  cwd: string;
  rootDir: string;
  deckRoot: string;
  deckId: string;
}

async function resolveDeckCtx(deckIdOverride?: string): Promise<ResolvedDeckCtx> {
  const cwd = process.cwd();
  const { config, rootDir } = await loadProjectConfig(cwd);
  const inPackageDir = rootDir.endsWith("ui-probe");
  const deckRoot =
    resolveAgainstRoot(rootDir, config.decks_root) ??
    (inPackageDir ? path.resolve(rootDir, "decks") : defaultDeckRoot());
  const deckId = deckIdOverride ?? config.deck;
  if (!deckId) {
    throw new Error("no deck — pass <deck-id> or set 'deck' in uiprobe.config.json");
  }
  return { cwd, rootDir, deckRoot, deckId };
}

async function readSlides(ctx: ResolvedDeckCtx): Promise<SlideDefinition[]> {
  const slidesPath = path.join(ctx.deckRoot, ctx.deckId, "slides.json");
  if (!existsSync(slidesPath)) {
    throw new Error(`slides.json not found at ${slidesPath}`);
  }
  const raw = await readFile(slidesPath, "utf-8");
  return JSON.parse(raw) as SlideDefinition[];
}

async function writeSlides(ctx: ResolvedDeckCtx, slides: SlideDefinition[]): Promise<void> {
  const slidesPath = path.join(ctx.deckRoot, ctx.deckId, "slides.json");
  await writeFile(slidesPath, `${JSON.stringify(slides, null, 2)}\n`, "utf-8");
}

async function addSlideCommand(args: string[]): Promise<void> {
  const slideId = args.find((arg) => !arg.startsWith("--")) ?? null;
  if (!slideId) {
    console.error("missing <slide-id>");
    usage();
    process.exitCode = 1;
    return;
  }
  const route = takeFlag(args, "--route");
  if (!route) {
    console.error("missing --route <pattern>");
    process.exitCode = 1;
    return;
  }
  const title = takeFlag(args, "--title") ?? slideId;
  const kindRaw = takeFlag(args, "--kind") ?? "page";
  if (!["page", "modal", "panel"].includes(kindRaw)) {
    console.error(`invalid --kind '${kindRaw}'; must be page|modal|panel`);
    process.exitCode = 1;
    return;
  }
  const ctx = await resolveDeckCtx();
  const slides = await readSlides(ctx);
  if (slides.some((entry) => entry.slide_id === slideId)) {
    console.error(`slide '${slideId}' already exists`);
    process.exitCode = 1;
    return;
  }
  const newSlide: SlideDefinition = {
    slide_id: slideId,
    deck_id: ctx.deckId,
    surface_type: kindRaw,
    route_pattern: route,
    surface_id: slideId,
    title,
    expected_outcome: "",
    journey_refs: [],
    target_elements: [],
    speaker_notes: [],
    special_checks: [],
    recent_changes: [],
    known_risks: [],
  };
  slides.push(newSlide);
  await writeSlides(ctx, slides);
  console.log(`added slide '${slideId}' (${kindRaw}, ${route}) to deck '${ctx.deckId}'`);
}

async function deleteSlideCommand(args: string[]): Promise<void> {
  const slideId = args.find((arg) => !arg.startsWith("--"));
  if (!slideId) {
    console.error("missing <slide-id>");
    process.exitCode = 1;
    return;
  }
  const ctx = await resolveDeckCtx();
  const slides = await readSlides(ctx);
  const idx = slides.findIndex((entry) => entry.slide_id === slideId);
  if (idx === -1) {
    console.error(`slide '${slideId}' not found in deck '${ctx.deckId}'`);
    process.exitCode = 1;
    return;
  }
  slides.splice(idx, 1);
  await writeSlides(ctx, slides);
  console.log(`removed slide '${slideId}' from deck '${ctx.deckId}'`);
}

async function listSlidesCommand(): Promise<void> {
  const ctx = await resolveDeckCtx();
  const slides = await readSlides(ctx);
  if (slides.length === 0) {
    console.log(`(deck '${ctx.deckId}' has no slides)`);
    return;
  }
  console.log(`deck '${ctx.deckId}' (${slides.length} slide${slides.length === 1 ? "" : "s"}):`);
  for (const slide of slides) {
    const noteCount = slide.speaker_notes.length + slide.special_checks.length;
    const noteSuffix = noteCount === 0 ? "" : `  · ${noteCount} note${noteCount === 1 ? "" : "s"}`;
    console.log(`  [${slide.surface_type.padEnd(6)}] ${slide.slide_id.padEnd(28)} ${slide.route_pattern}${noteSuffix}`);
  }
}

async function treeCommand(): Promise<void> {
  const ctx = await resolveDeckCtx();
  const slides = await readSlides(ctx);
  if (slides.length === 0) {
    console.log(`(deck '${ctx.deckId}' has no slides)`);
    return;
  }
  const tree = buildSlideTree(slides);
  const byId = new Map(slides.map((slide) => [slide.slide_id, slide]));
  const roots = slides
    .filter((slide) => tree.get(slide.slide_id)?.parentId === null)
    .map((slide) => slide.slide_id);
  console.log(`deck '${ctx.deckId}':`);
  for (let i = 0; i < roots.length; i += 1) {
    const last = i === roots.length - 1;
    printTreeNode(roots[i], byId, tree, "", roots.length > 1 ? (last ? "└─ " : "├─ ") : "", last);
  }
}

function printTreeNode(
  slideId: string,
  byId: Map<string, SlideDefinition>,
  tree: ReturnType<typeof buildSlideTree>,
  ancestorPrefix: string,
  marker: string,
  isLastAtLevel: boolean,
): void {
  const slide = byId.get(slideId);
  if (!slide) return;
  const noteCount = slide.speaker_notes.length + slide.special_checks.length;
  const tag = `[${slide.surface_type}]`;
  const noteSuffix = noteCount > 0 ? ` · ${noteCount} note${noteCount === 1 ? "" : "s"}` : "";
  console.log(`  ${ancestorPrefix}${marker}${tag} ${slide.slide_id}  ${slide.route_pattern}${noteSuffix}`);
  const childIds = tree.get(slideId)?.childIds ?? [];
  // What ancestor-prefix do CHILDREN of this node use?
  const childPrefix =
    marker === ""
      ? ancestorPrefix
      : ancestorPrefix + (isLastAtLevel ? "   " : "│  ");
  for (let i = 0; i < childIds.length; i += 1) {
    const last = i === childIds.length - 1;
    printTreeNode(childIds[i], byId, tree, childPrefix, last ? "└─ " : "├─ ", last);
  }
}

export async function deckCommand(args: string[]): Promise<void> {
  const [sub, ...rest] = args;
  if (!sub) {
    usage();
    process.exitCode = 1;
    return;
  }
  if (sub === "reset") return resetCommand(rest);
  if (sub === "add-slide") return addSlideCommand(rest);
  if (sub === "delete-slide") return deleteSlideCommand(rest);
  if (sub === "list-slides") return listSlidesCommand();
  if (sub === "tree") return treeCommand();
  console.error(`unknown deck subcommand: ${sub}`);
  usage();
  process.exitCode = 1;
}
