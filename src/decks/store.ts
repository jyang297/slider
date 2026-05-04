import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { ActiveDeckContext, DeckDefinition, SlideDefinition } from "../models.js";
import { findParentSlide } from "./tree.js";

function routePatternFromTarget(target: string): string {
  const url = new URL(target);
  if (url.protocol === "file:") {
    return `/${path.basename(url.pathname)}`;
  }
  return url.pathname || "/";
}

async function loadJsonFile<T>(filePath: string): Promise<T> {
  const content = await readFile(filePath, "utf-8");
  return JSON.parse(content) as T;
}

function focusAffinity(slide: SlideDefinition, focus: string[]): number {
  let score = 0;
  if (focus.includes("modal") && slide.surface_type === "modal") {
    score += 5;
  }
  if (focus.includes("upload") && (slide.surface_id.includes("upload") || slide.special_checks.some((item) => item.toLowerCase().includes("upload")))) {
    score += 4;
  }
  if (focus.includes("mobile") && slide.known_risks.some((item) => item.toLowerCase().includes("mobile"))) {
    score += 2;
  }
  return score;
}

function slideMatchReason(slide: SlideDefinition, routePattern: string, journey: string, focus: string[]): string {
  const reasons: string[] = [];
  if (slide.route_pattern === routePattern) {
    reasons.push("same route");
  }
  if (slide.journey_refs.includes(journey)) {
    reasons.push("declared journey");
  } else if (slide.slide_id.includes(journey) || slide.surface_id.includes(journey)) {
    reasons.push("journey affinity");
  }
  if (focusAffinity(slide, focus) > 0) {
    reasons.push("focus affinity");
  }
  if (reasons.length === 0) {
    reasons.push("deck default");
  }
  return reasons.join(" + ");
}

function scoreSlide(slide: SlideDefinition, routePattern: string, journey: string, focus: string[]): number {
  let score = 0;
  if (slide.route_pattern === routePattern) {
    score += 10;
  }
  if (slide.journey_refs.includes(journey)) {
    score += 8;
  } else if (slide.slide_id.includes(journey) || slide.surface_id.includes(journey)) {
    score += 3;
  }
  score += focusAffinity(slide, focus);
  return score;
}

export async function loadDeckContext(
  deckRoot: string,
  deckId: string,
  target: string,
  journey: string,
  focus: string[],
  sessionFocus: string[],
): Promise<ActiveDeckContext> {
  const routePattern = routePatternFromTarget(target);
  const deckPath = path.join(deckRoot, deckId, "deck.json");
  const slidesPath = path.join(deckRoot, deckId, "slides.json");

  const deck = await loadJsonFile<DeckDefinition>(deckPath);
  const slides = await loadJsonFile<SlideDefinition[]>(slidesPath);
  const slide = [...slides].sort((left, right) => scoreSlide(right, routePattern, journey, focus) - scoreSlide(left, routePattern, journey, focus))[0];

  if (!slide) {
    throw new Error(`no slide found in deck: ${deckId}`);
  }

  const parent = findParentSlide(slides, slide.slide_id);
  const parentGuidance = parent
    ? [...parent.speaker_notes, ...parent.special_checks]
    : [];

  return {
    deck_id: deck.deck_id,
    slide_id: slide.slide_id,
    slide_title: slide.title,
    surface_type: slide.surface_type,
    expected_outcome: slide.expected_outcome,
    target_elements: slide.target_elements,
    global_guidance: deck.global_guidance,
    speaker_notes: slide.speaker_notes,
    special_checks: slide.special_checks,
    recent_changes: slide.recent_changes,
    known_risks: slide.known_risks,
    session_focus: sessionFocus,
    match_reason: slideMatchReason(slide, routePattern, journey, focus),
    parent_slide_id: parent?.slide_id ?? null,
    parent_slide_title: parent?.title ?? null,
    parent_guidance: parentGuidance,
  };
}

export function defaultDeckRoot(): string {
  const currentFile = fileURLToPath(import.meta.url);
  return path.resolve(path.dirname(currentFile), "..", "..", "decks");
}
