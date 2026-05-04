import { mkdir } from "node:fs/promises";
import path from "node:path";

import { chromium, devices, type BrowserContext, type ConsoleMessage } from "playwright";

import type { ActiveDeckContext, BrowserRunArtifacts, ReviewRequest, StepArtifact } from "../models.js";
import type { Recipe } from "../recipes/contract.js";
import { runRecipeJourney } from "../recipes/interpreter.js";
import { setupInteractiveSession } from "./interactive.js";

const MOBILE_DEVICE = devices["iPhone 13"];

async function runViewport(args: {
  request: ReviewRequest;
  deck: ActiveDeckContext;
  recipe: Recipe;
  outputDir: string;
  viewportName: "desktop" | "mobile";
  tracePath: string | null;
  deckRoot: string;
}): Promise<{ steps: StepArtifact[]; missingSignals: string[] }> {
  const { request, deck, recipe, outputDir, viewportName, tracePath, deckRoot } = args;
  const headless = !request.headed;
  const browser = await chromium.launch({ headless });
  const context: BrowserContext =
    viewportName === "mobile"
      ? await browser.newContext({ ...MOBILE_DEVICE })
      : await browser.newContext({ viewport: { width: 1440, height: 960 } });

  const page = await context.newPage();
  const consoleEvents: string[] = [];
  let requestCount = 0;
  let failedRequestCount = 0;

  page.on("console", (message: ConsoleMessage) => {
    consoleEvents.push(`[${message.type()}] ${message.text()}`);
  });
  page.on("request", () => {
    requestCount += 1;
  });
  page.on("requestfailed", () => {
    failedRequestCount += 1;
  });

  if (tracePath) {
    await context.tracing.start({ screenshots: true, snapshots: true });
  }

  try {
    await page.goto(request.target, { waitUntil: "load" });
    await page.waitForTimeout(100);

    const interactive =
      request.interactive
        ? await setupInteractiveSession({ page, recipe, deck, deckRoot, viewportName })
        : null;

    try {
      const result = await runRecipeJourney({
        page,
        recipe,
        journeyName: request.journey,
        deck,
        viewportName,
        outputDir,
        consoleEvents,
        getRequestCount: () => requestCount,
        getFailedRequestCount: () => failedRequestCount,
        onSnapshotComplete: interactive?.onSnapshotComplete,
      });

      if (tracePath) {
        await context.tracing.stop({ path: tracePath });
      }

      return { steps: result.steps, missingSignals: result.missingSignals };
    } finally {
      if (interactive) await interactive.dispose();
    }
  } finally {
    await context.close();
    await browser.close();
  }
}

export async function runPlaywrightReview(
  request: ReviewRequest,
  deck: ActiveDeckContext,
  recipe: Recipe,
  outputDir: string,
  deckRoot: string,
): Promise<BrowserRunArtifacts> {
  const resolvedOutputDir = path.resolve(outputDir);
  await mkdir(path.join(resolvedOutputDir, "artifacts", "screenshots"), { recursive: true });
  await mkdir(path.join(resolvedOutputDir, "artifacts", "dom"), { recursive: true });
  await mkdir(path.join(resolvedOutputDir, "artifacts", "trace"), { recursive: true });

  const traceRelativePath = path.join("artifacts", "trace", "desktop-trace.zip");
  const traceAbsolutePath = path.join(resolvedOutputDir, traceRelativePath);

  const includeDesktop = request.viewportMode !== "mobile_only";
  const includeMobile =
    request.viewportMode === "desktop_and_mobile" || request.viewportMode === "mobile_only";

  const desktopRun = includeDesktop
    ? await runViewport({
        request,
        deck,
        recipe,
        outputDir: resolvedOutputDir,
        viewportName: "desktop",
        tracePath: traceAbsolutePath,
        deckRoot,
      })
    : { steps: [], missingSignals: ["desktop viewport skipped"] };

  const mobileRun = includeMobile
    ? await runViewport({
        request,
        deck,
        recipe,
        outputDir: resolvedOutputDir,
        viewportName: "mobile",
        tracePath: includeDesktop ? null : traceAbsolutePath,
        deckRoot,
      })
    : { steps: [], missingSignals: ["mobile viewport skipped (pass --mobile to include)"] };

  return {
    steps: [...desktopRun.steps, ...mobileRun.steps],
    trace_zip: traceRelativePath,
    missing_signals: [...desktopRun.missingSignals, ...mobileRun.missingSignals],
  };
}
