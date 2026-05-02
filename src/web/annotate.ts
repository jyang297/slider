import path from "node:path";

import type { Recipe } from "../recipes/contract.js";
import { loadLatestRun, type UiPaths } from "./state.js";

export type SurfaceKind = "modal" | "bbox" | "focus";

export interface AnnotateTarget {
  name: string;
  kind: SurfaceKind;
  acked: boolean;
  selectorHint: string | null;
  screenshotUrl: string | null;
  bbox: [number, number, number, number] | null;
  viewport: { name: string; width: number; height: number } | null;
  stepLabel: string | null;
}

interface BboxHit {
  step_id: string;
  label: string;
  screenshot_path: string | null;
  viewport: { name: string; width: number; height: number };
  bbox: [number, number, number, number];
}

interface ModalHit {
  step_id: string;
  label: string;
  screenshot_path: string | null;
  viewport: { name: string; width: number; height: number };
}

function classifySurface(name: string, recipe: Recipe): SurfaceKind {
  if (recipe.tracked_modals.some((entry) => entry.name === name)) return "modal";
  if (recipe.tracked_bboxes.some((entry) => entry.name === name)) return "bbox";
  return "focus";
}

function selectorHintFor(name: string, kind: SurfaceKind, recipe: Recipe): string | null {
  if (kind === "modal") {
    const entry = recipe.tracked_modals.find((modal) => modal.name === name);
    if (!entry) return null;
    return recipe.selectors[entry.selector]?.[0] ?? null;
  }
  if (kind === "bbox") {
    const entry = recipe.tracked_bboxes.find((bbox) => bbox.name === name);
    if (!entry) return null;
    return recipe.selectors[entry.selector]?.[0] ?? null;
  }
  return null;
}

function findLatestBboxHit(
  name: string,
  steps: ReadonlyArray<{
    step_id: string;
    label: string;
    screenshot_path: string | null;
    viewport: { name: string; width: number; height: number };
    element_bboxes: Array<{
      name: string;
      bbox: [number, number, number, number];
    }>;
  }>,
): BboxHit | null {
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (!step.screenshot_path) continue;
    const match = step.element_bboxes.find((entry) => entry.name === name);
    if (match) {
      return {
        step_id: step.step_id,
        label: step.label,
        screenshot_path: step.screenshot_path,
        viewport: step.viewport,
        bbox: match.bbox,
      };
    }
  }
  return null;
}

function findLatestModalHit(
  name: string,
  steps: ReadonlyArray<{
    step_id: string;
    label: string;
    screenshot_path: string | null;
    viewport: { name: string; width: number; height: number };
    visible_modals: Array<{ name: string }>;
  }>,
): ModalHit | null {
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (!step.screenshot_path) continue;
    if (step.visible_modals.some((modal) => modal.name === name)) {
      return {
        step_id: step.step_id,
        label: step.label,
        screenshot_path: step.screenshot_path,
        viewport: step.viewport,
      };
    }
  }
  return null;
}

function buildScreenshotUrl(runDir: string, screenshotPath: string): string {
  // screenshotPath looks like "artifacts/screenshots/desktop-step_01.png".
  const filename = path.basename(screenshotPath);
  return `/api/runs/${encodeURIComponent(runDir)}/screenshots/${encodeURIComponent(filename)}`;
}

export async function buildAnnotateTargets(
  paths: UiPaths,
  recipe: Recipe,
  knownSurfaces: ReadonlySet<string>,
): Promise<AnnotateTarget[]> {
  const surfaceNames = new Set<string>();
  for (const modal of recipe.tracked_modals) surfaceNames.add(modal.name);
  for (const bbox of recipe.tracked_bboxes) surfaceNames.add(bbox.name);

  const latest = await loadLatestRun(paths.rootDir);
  const steps = latest?.bundle?.steps ?? [];

  const targets: AnnotateTarget[] = [];
  for (const name of [...surfaceNames].sort()) {
    const kind = classifySurface(name, recipe);
    if (kind === "focus") continue; // focus areas have no element to crop
    const selectorHint = selectorHintFor(name, kind, recipe);
    let screenshotUrl: string | null = null;
    let bbox: [number, number, number, number] | null = null;
    let viewport: AnnotateTarget["viewport"] = null;
    let stepLabel: string | null = null;

    if (kind === "bbox") {
      const hit = findLatestBboxHit(name, steps as never);
      if (hit && hit.screenshot_path && latest) {
        screenshotUrl = buildScreenshotUrl(latest.runDir, hit.screenshot_path);
        bbox = hit.bbox;
        viewport = hit.viewport;
        stepLabel = hit.label;
      }
    } else if (kind === "modal") {
      const hit = findLatestModalHit(name, steps as never);
      if (hit && hit.screenshot_path && latest) {
        screenshotUrl = buildScreenshotUrl(latest.runDir, hit.screenshot_path);
        viewport = hit.viewport;
        stepLabel = hit.label;
      }
    }

    targets.push({
      name,
      kind,
      acked: knownSurfaces.has(name),
      selectorHint,
      screenshotUrl,
      bbox,
      viewport,
      stepLabel,
    });
  }
  return targets;
}

export function resolveScreenshotPath(rootDir: string, runDir: string, filename: string): string | null {
  if (runDir.includes("/") || runDir.includes("..") || runDir.startsWith(".")) return null;
  if (filename.includes("/") || filename.includes("..")) return null;
  const target = path.resolve(rootDir, ".uiprobe", "runs", runDir, "artifacts", "screenshots", filename);
  const expectedPrefix = path.resolve(rootDir, ".uiprobe", "runs", runDir, "artifacts", "screenshots");
  if (!target.startsWith(expectedPrefix)) return null;
  return target;
}
