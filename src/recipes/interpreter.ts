import path from "node:path";
import { writeFile } from "node:fs/promises";

import type { Page } from "playwright";

import type { ActiveDeckContext, StepArtifact } from "../models.js";
import type { Recipe, RecipeJourney, RecipeStep } from "./contract.js";
import { evaluateSignals, firstVisibleSelector, trackedElementBboxes, visibleModalEntries } from "./signal-eval.js";

export interface SnapshotInfo {
  stepId: string;
  visibleSurfaces: string[];
}

export interface InterpreterInputs {
  page: Page;
  recipe: Recipe;
  journeyName: string;
  deck: ActiveDeckContext;
  viewportName: string;
  outputDir: string;
  consoleEvents: string[];
  getRequestCount: () => number;
  getFailedRequestCount: () => number;
  onSnapshotComplete?: (snapshot: SnapshotInfo) => Promise<void>;
}

export interface InterpreterResult {
  steps: StepArtifact[];
  missingSignals: string[];
}

async function textSummary(page: Page, recipe: Recipe, deck: ActiveDeckContext): Promise<string[]> {
  const summary: string[] = [];
  const title = await page.title().catch(() => "");
  if (title) {
    summary.push(`Document title: ${title}.`);
  }
  const signals = await evaluateSignals(page, recipe);
  if (signals.length > 0) {
    summary.push(`Observed signals: ${signals.join(", ")}.`);
  }
  summary.push(`Expected outcome for slide ${deck.slide_id}: ${deck.expected_outcome}`);
  return summary;
}

export async function buildStepArtifact(args: {
  page: Page;
  recipe: Recipe;
  deck: ActiveDeckContext;
  label: string;
  action: string;
  viewportName: string;
  stepNumber: number;
  outputDir: string;
  consoleEvents: string[];
  additionalSignals?: string[];
  additionalSummary?: string[];
  requestCount: number;
  failedRequestCount: number;
}): Promise<StepArtifact> {
  const {
    page,
    recipe,
    deck,
    label,
    action,
    viewportName,
    stepNumber,
    outputDir,
    consoleEvents,
    additionalSignals = [],
    additionalSummary = [],
    requestCount,
    failedRequestCount,
  } = args;
  const stepId = `${viewportName}-step_${String(stepNumber).padStart(2, "0")}`;
  const screenshotRelativePath = path.join("artifacts", "screenshots", `${stepId}.png`);
  const domRelativePath = path.join("artifacts", "dom", `${stepId}.html`);
  const screenshotPath = path.join(outputDir, screenshotRelativePath);
  const domPath = path.join(outputDir, domRelativePath);
  const viewportSize = page.viewportSize() ?? { width: 0, height: 0 };

  await page.screenshot({ path: screenshotPath, fullPage: true });
  await writeFile(domPath, await page.content());

  const baseSignals = await evaluateSignals(page, recipe);
  const mergedSignals = [...new Set([...baseSignals, ...additionalSignals])];
  const baseSummary = await textSummary(page, recipe, deck);

  return {
    step_id: stepId,
    label,
    action,
    url: page.url(),
    viewport: { name: viewportName, width: viewportSize.width, height: viewportSize.height },
    screenshot_path: screenshotRelativePath,
    dom_snapshot_path: domRelativePath,
    console_events: [...consoleEvents],
    text_summary: [...baseSummary, ...additionalSummary],
    observed_signals: mergedSignals,
    network_summary: { requests: requestCount, failed_requests: failedRequestCount },
    active_slide_id: deck.slide_id,
    visible_modals: await visibleModalEntries(page, recipe),
    element_bboxes: await trackedElementBboxes(page, recipe),
  };
}

function renderNote(template: string | undefined, selector: string): string | null {
  if (!template) return null;
  return template.replace(/\{selector\}/g, selector);
}

function pushNote(pendingNotes: string[], note: string | null, merge: boolean): void {
  if (note === null) return;
  if (merge && pendingNotes.length > 0) {
    pendingNotes[pendingNotes.length - 1] = pendingNotes[pendingNotes.length - 1] + note;
  } else {
    pendingNotes.push(note);
  }
}

export async function runRecipeJourney(inputs: InterpreterInputs): Promise<InterpreterResult> {
  const { page, recipe, journeyName, deck, viewportName, outputDir, consoleEvents, getRequestCount, getFailedRequestCount, onSnapshotComplete } = inputs;
  const steps: StepArtifact[] = [];
  const missingSignals: string[] = [];
  let stepNumber = 0;

  const pushSnapshot = async (args: {
    label: string;
    action: string;
    pendingNotes: string[];
    pendingSignals: string[];
    pendingSummary: string[];
  }): Promise<void> => {
    stepNumber += 1;
    const artifact = await buildStepArtifact({
      page,
      recipe,
      deck,
      label: args.label,
      action: args.action,
      viewportName,
      stepNumber,
      outputDir,
      consoleEvents: [...consoleEvents, ...args.pendingNotes],
      additionalSignals: args.pendingSignals,
      additionalSummary: args.pendingSummary,
      requestCount: getRequestCount(),
      failedRequestCount: getFailedRequestCount(),
    });
    steps.push(artifact);
    if (onSnapshotComplete) {
      // Slide-based prompting: a slide is an interface (page / modal / panel),
      // not an individual data-uiprobe-tagged element. We prompt at slide
      // granularity so a page with 12 tagged sub-elements yields 1 prompt, not 12.
      const seen = new Set<string>();
      const visibleSurfaces: string[] = [];
      if (deck.slide_id && !seen.has(deck.slide_id)) {
        seen.add(deck.slide_id);
        visibleSurfaces.push(deck.slide_id);
      }
      for (const modal of artifact.visible_modals) {
        if (!seen.has(modal.name)) { seen.add(modal.name); visibleSurfaces.push(modal.name); }
      }
      // Auto-detect any visible dialog/modal in the DOM, even if the recipe
      // doesn't declare it. Pop-out windows are slides — interactive should
      // prompt for them without forcing a recipe edit first.
      const detectedModals = await page
        .$$eval('[role="dialog"], [aria-modal="true"]', (nodes) =>
          nodes
            .filter((node) => {
              const style = window.getComputedStyle(node as HTMLElement);
              if (style.display === "none" || style.visibility === "hidden") return false;
              const rect = (node as HTMLElement).getBoundingClientRect();
              return rect.width > 0 && rect.height > 0;
            })
            .map((node) => {
              const el = node as HTMLElement;
              return el.getAttribute("data-uiprobe") || el.id || null;
            })
            .filter((value): value is string => Boolean(value)),
        )
        .catch(() => [] as string[]);
      for (const name of detectedModals) {
        if (!seen.has(name)) { seen.add(name); visibleSurfaces.push(name); }
      }
      await onSnapshotComplete({ stepId: artifact.step_id, visibleSurfaces });
    }
  };

  await pushSnapshot({
    label: "load target surface",
    action: "navigate",
    pendingNotes: [],
    pendingSignals: [],
    pendingSummary: [],
  });

  const journey: RecipeJourney | undefined = recipe.journeys[journeyName];
  if (!journey) {
    missingSignals.push(`${viewportName}: unsupported journey ${journeyName}`);
    return { steps, missingSignals };
  }

  const pendingNotes: string[] = [];
  const pendingSignals: string[] = [];
  const pendingSummary: string[] = [];
  let shortCircuit = false;

  const resetPending = () => {
    pendingNotes.length = 0;
    pendingSignals.length = 0;
    pendingSummary.length = 0;
    shortCircuit = false;
  };

  for (const step of journey.steps) {
    if (shortCircuit && step.kind !== "snapshot") {
      continue;
    }
    await executeStep(step, {
      page,
      recipe,
      viewportName,
      pendingNotes,
      pendingSignals,
      pendingSummary,
      missingSignals,
      onShortCircuit: () => {
        shortCircuit = true;
      },
      pushSnapshot,
      resetPending,
    });
  }

  return { steps, missingSignals };
}

interface StepContext {
  page: Page;
  recipe: Recipe;
  viewportName: string;
  pendingNotes: string[];
  pendingSignals: string[];
  pendingSummary: string[];
  missingSignals: string[];
  onShortCircuit: () => void;
  pushSnapshot: (args: { label: string; action: string; pendingNotes: string[]; pendingSignals: string[]; pendingSummary: string[] }) => Promise<void>;
  resetPending: () => void;
}

async function executeStep(step: RecipeStep, ctx: StepContext): Promise<void> {
  if (step.kind === "click") {
    const group = ctx.recipe.selectors[step.selector] ?? [];
    const selector = await firstVisibleSelector(ctx.page, group);
    if (!selector) {
      const missingNote = renderNote(step.note_on_missing, step.selector);
      if (missingNote !== null) ctx.pendingNotes.push(missingNote);
      if (step.missing_signal) ctx.pendingSignals.push(step.missing_signal);
      if (step.missing_report) ctx.missingSignals.push(`${ctx.viewportName}: ${step.missing_report}`);
      if (!step.optional) ctx.onShortCircuit();
      return;
    }
    await ctx.page.locator(selector).first().click();
    if (step.wait_ms !== undefined) {
      await ctx.page.waitForTimeout(step.wait_ms);
    }
    const successNote = renderNote(step.note_on_success, selector);
    if (successNote !== null) ctx.pendingNotes.push(successNote);
    return;
  }
  if (step.kind === "upload") {
    const group = ctx.recipe.selectors[step.selector] ?? [];
    const selector = await firstVisibleSelector(ctx.page, group);
    if (!selector) {
      const missingNote = renderNote(step.note_on_missing, step.selector);
      if (missingNote !== null) ctx.pendingNotes.push(missingNote);
      if (step.missing_signal) ctx.pendingSignals.push(step.missing_signal);
      if (step.missing_report) ctx.missingSignals.push(`${ctx.viewportName}: ${step.missing_report}`);
      if (!step.optional) ctx.onShortCircuit();
      return;
    }
    await ctx.page.locator(selector).setInputFiles({
      name: step.file.name,
      mimeType: step.file.mime,
      buffer: Buffer.from(step.file.contents, "utf-8"),
    });
    if (step.wait_ms !== undefined) {
      await ctx.page.waitForTimeout(step.wait_ms);
    }
    const successNote = renderNote(step.note_on_success, selector);
    if (successNote !== null) ctx.pendingNotes.push(successNote);
    return;
  }
  if (step.kind === "wait") {
    await ctx.page.waitForTimeout(step.ms);
    return;
  }
  if (step.kind === "check_signal") {
    const signalRule = ctx.recipe.signals[step.signal];
    let result = false;
    if (signalRule) {
      const signals = await evaluateSignals(ctx.page, ctx.recipe);
      result = signals.includes(step.signal);
    }
    if (result) {
      if (step.on_true) ctx.pendingSignals.push(step.on_true);
      pushNote(ctx.pendingNotes, step.note_on_true ?? null, step.merge_with_last_note ?? false);
    } else {
      if (step.on_false) ctx.pendingSignals.push(step.on_false);
      pushNote(ctx.pendingNotes, step.note_on_false ?? null, step.merge_with_last_note ?? false);
    }
    return;
  }
  if (step.kind === "snapshot") {
    const summaryForSnapshot = [...ctx.pendingSummary, ...(step.summary ?? [])];
    await ctx.pushSnapshot({
      label: step.label,
      action: step.action,
      pendingNotes: [...ctx.pendingNotes],
      pendingSignals: [...ctx.pendingSignals],
      pendingSummary: summaryForSnapshot,
    });
    ctx.resetPending();
    return;
  }
}
