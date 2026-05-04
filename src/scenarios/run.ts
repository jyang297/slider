import { mkdir } from "node:fs/promises";
import path from "node:path";

import { chromium, type ConsoleMessage, type Locator, type Page } from "playwright";

import { generatePng } from "./image.js";
import type {
  AssertionResult,
  ScenarioAssertion,
  ScenarioPlan,
  ScenarioResult,
  ScenarioStep,
  ScenarioStepResult,
  ScenarioViewport,
} from "./contract.js";

interface RunArgs {
  plan: ScenarioPlan;
  target: string;
  outputDir: string;
  headed?: boolean;
}

function resolveViewport(
  spec: ScenarioViewport | undefined,
): { width: number; height: number; deviceScaleFactor?: number } {
  if (!spec || spec === "desktop") return { width: 1440, height: 960 };
  if (spec === "mobile") return { width: 390, height: 844, deviceScaleFactor: 2 };
  return { width: spec.width, height: spec.height, deviceScaleFactor: spec.device_scale_factor };
}

function resolveSelector(step: { uiprobe?: string; selector?: string }): string {
  if (step.uiprobe) return `[data-uiprobe='${step.uiprobe}']`;
  if (step.selector) return step.selector;
  throw new Error("step is missing both 'uiprobe' and 'selector'");
}

async function locator(page: Page, step: { uiprobe?: string; selector?: string }): Promise<Locator> {
  return page.locator(resolveSelector(step)).first();
}

async function takeStepScreenshot(
  page: Page,
  outputDir: string,
  index: number,
  label: string,
): Promise<string> {
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const fileName = `step-${String(index).padStart(2, "0")}-${slug || "step"}.png`;
  const relPath = path.join("artifacts", "screenshots", fileName);
  await page.screenshot({ path: path.join(outputDir, relPath), fullPage: true });
  return relPath;
}

async function evaluateAssertions(
  page: Page,
  assertions: ScenarioAssertion[],
  consoleEvents: string[],
): Promise<AssertionResult[]> {
  const results: AssertionResult[] = [];
  for (let index = 0; index < assertions.length; index += 1) {
    const a = assertions[index];
    const description = a.description ?? defaultAssertionDescription(a);
    try {
      if (a.kind === "selector_visible") {
        const sel = resolveSelector({ uiprobe: a.uiprobe, selector: a.selector });
        const visible = await page.locator(sel).first().isVisible().catch(() => false);
        results.push({ index, kind: a.kind, description, passed: visible });
        continue;
      }
      if (a.kind === "text_contains") {
        const sel = a.uiprobe || a.selector
          ? resolveSelector({ uiprobe: a.uiprobe, selector: a.selector })
          : "body";
        const text = (await page.locator(sel).first().textContent().catch(() => null)) ?? "";
        const passed = text.includes(a.text);
        results.push({
          index,
          kind: a.kind,
          description,
          passed,
          detail: passed ? undefined : `expected substring '${a.text}', got '${text.slice(0, 200)}'`,
        });
        continue;
      }
      if (a.kind === "console_includes") {
        const passed = consoleEvents.some((line) => line.includes(a.pattern));
        results.push({
          index,
          kind: a.kind,
          description,
          passed,
          detail: passed ? undefined : `no console event contained '${a.pattern}' across ${consoleEvents.length} events`,
        });
        continue;
      }
      if (a.kind === "console_excludes") {
        const offending = consoleEvents.find((line) => line.includes(a.pattern));
        const passed = !offending;
        results.push({
          index,
          kind: a.kind,
          description,
          passed,
          detail: passed
            ? undefined
            : `console contained '${a.pattern}' (e.g. "${offending?.slice(0, 200)}")`,
        });
        continue;
      }
      if (a.kind === "bbox_within_viewport") {
        const sel = resolveSelector({ uiprobe: a.uiprobe, selector: a.selector });
        const handle = page.locator(sel).first();
        const bbox = await handle.boundingBox().catch(() => null);
        const viewport = page.viewportSize();
        if (!bbox || !viewport) {
          results.push({
            index,
            kind: a.kind,
            description,
            passed: false,
            detail: `element not measurable (bbox=${bbox ? "ok" : "null"}, viewport=${viewport ? "ok" : "null"})`,
          });
          continue;
        }
        const padding = a.padding_px ?? 0;
        const insideLeft = bbox.x >= -padding;
        const insideTop = bbox.y >= -padding;
        const insideRight = bbox.x + bbox.width <= viewport.width + padding;
        const insideBottom = bbox.y + bbox.height <= viewport.height + padding;
        const passed = insideLeft && insideTop && insideRight && insideBottom;
        results.push({
          index,
          kind: a.kind,
          description,
          passed,
          detail: passed
            ? undefined
            : `bbox (x=${bbox.x.toFixed(0)}, y=${bbox.y.toFixed(0)}, w=${bbox.width.toFixed(0)}, h=${bbox.height.toFixed(0)}) overflows viewport ${viewport.width}×${viewport.height}` +
              ` [${[
                !insideLeft ? "off-left" : null,
                !insideTop ? "off-top" : null,
                !insideRight ? "off-right" : null,
                !insideBottom ? "off-bottom" : null,
              ]
                .filter(Boolean)
                .join(", ")}]`,
        });
        continue;
      }
      if (a.kind === "bbox_min_size") {
        const sel = resolveSelector({ uiprobe: a.uiprobe, selector: a.selector });
        const handle = page.locator(sel).first();
        const bbox = await handle.boundingBox().catch(() => null);
        if (!bbox) {
          results.push({
            index,
            kind: a.kind,
            description,
            passed: false,
            detail: "element not measurable",
          });
          continue;
        }
        const minW = a.min_width ?? 0;
        const minH = a.min_height ?? 0;
        const passed = bbox.width >= minW && bbox.height >= minH;
        results.push({
          index,
          kind: a.kind,
          description,
          passed,
          detail: passed
            ? undefined
            : `bbox ${bbox.width.toFixed(0)}×${bbox.height.toFixed(0)} below min ${minW}×${minH}`,
        });
        continue;
      }
    } catch (error) {
      results.push({
        index,
        kind: (a as { kind: ScenarioAssertion["kind"] }).kind,
        description,
        passed: false,
        detail: `assertion error: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  }
  return results;
}

function defaultAssertionDescription(a: ScenarioAssertion): string {
  if (a.kind === "selector_visible") return `${a.uiprobe ?? a.selector} is visible`;
  if (a.kind === "text_contains") return `text contains '${a.text}'`;
  if (a.kind === "console_includes") return `console contains '${a.pattern}'`;
  if (a.kind === "console_excludes") return `console does NOT contain '${a.pattern}'`;
  if (a.kind === "bbox_within_viewport") return `${a.uiprobe ?? a.selector} bbox fits within viewport`;
  if (a.kind === "bbox_min_size") return `${a.uiprobe ?? a.selector} bbox >= ${a.min_width ?? "?"}×${a.min_height ?? "?"}`;
  return "(unknown assertion)";
}

async function runStep(
  page: Page,
  step: ScenarioStep,
  index: number,
  outputDir: string,
): Promise<ScenarioStepResult> {
  const start = Date.now();
  const baseResult = (note: string, ok: boolean, extras: Partial<ScenarioStepResult> = {}): ScenarioStepResult => ({
    index,
    kind: step.kind,
    ok,
    note,
    duration_ms: Date.now() - start,
    ...extras,
  });

  if (step.kind === "wait") {
    await page.waitForTimeout(step.ms);
    return baseResult(`waited ${step.ms}ms`, true);
  }

  if (step.kind === "press_key") {
    await page.keyboard.press(step.key);
    return baseResult(`pressed ${step.key}`, true);
  }

  if (step.kind === "snapshot") {
    const screenshot = await takeStepScreenshot(page, outputDir, index, step.label);
    return baseResult(`captured snapshot '${step.label}'`, true, { screenshot_path: screenshot });
  }

  if (step.kind === "wait_visible") {
    const sel = resolveSelector(step);
    const timeout = step.timeout_ms ?? 4000;
    try {
      await page.locator(sel).first().waitFor({ state: "visible", timeout });
      return baseResult(`'${sel}' became visible within ${timeout}ms`, true, { selector_used: sel });
    } catch {
      return baseResult(`'${sel}' did not become visible within ${timeout}ms`, false, { selector_used: sel });
    }
  }

  if (step.kind === "click") {
    const sel = resolveSelector(step);
    const handle = await locator(page, step);
    const visible = await handle.isVisible().catch(() => false);
    if (!visible) {
      if (step.optional) return baseResult(`'${sel}' not visible (optional, skipped)`, true, { selector_used: sel });
      return baseResult(`'${sel}' not visible — cannot click`, false, { selector_used: sel });
    }
    await handle.click();
    return baseResult(`clicked '${sel}'`, true, { selector_used: sel });
  }

  if (step.kind === "type") {
    const sel = resolveSelector(step);
    const handle = await locator(page, step);
    await handle.fill("");
    await handle.type(step.text, step.delay_ms ? { delay: step.delay_ms } : undefined);
    return baseResult(`typed ${step.text.length} chars into '${sel}'`, true, { selector_used: sel });
  }

  if (step.kind === "upload_image") {
    const sel = resolveSelector(step);
    const handle = await locator(page, step);
    const buffer = generatePng(step.width, step.height, step.rgb);
    const filename = step.filename ?? `synth-${step.width}x${step.height}.png`;
    await handle.setInputFiles({
      name: filename,
      mimeType: "image/png",
      buffer,
    });
    return baseResult(
      `uploaded synthetic ${step.width}x${step.height} PNG (${(buffer.length / 1024).toFixed(1)} KB) to '${sel}'`,
      true,
      { selector_used: sel },
    );
  }

  if (step.kind === "upload_text") {
    const sel = resolveSelector(step);
    const handle = await locator(page, step);
    await handle.setInputFiles({
      name: step.filename,
      mimeType: step.mime,
      buffer: Buffer.from(step.contents, "utf-8"),
    });
    return baseResult(`uploaded text fixture '${step.filename}' to '${sel}'`, true, { selector_used: sel });
  }

  return baseResult(`unknown step kind: ${(step as { kind: string }).kind}`, false);
}

export async function runScenario(args: RunArgs): Promise<ScenarioResult> {
  const { plan, target, outputDir, headed } = args;
  const startedAt = new Date().toISOString();
  await mkdir(path.join(outputDir, "artifacts", "screenshots"), { recursive: true });

  const browser = await chromium.launch({ headless: !headed });
  const viewport = resolveViewport(plan.viewport);
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.deviceScaleFactor,
  });
  const page = await context.newPage();
  const consoleEvents: string[] = [];
  page.on("console", (message: ConsoleMessage) => {
    consoleEvents.push(`[${message.type()}] ${message.text()}`);
  });

  const stepResults: ScenarioStepResult[] = [];
  let assertions: AssertionResult[] = [];
  let status: ScenarioResult["status"] = "pass";
  let errorMessage: string | undefined;

  try {
    await page.goto(target, { waitUntil: "load" });
    await page.waitForTimeout(150);
    for (let i = 0; i < plan.steps.length; i += 1) {
      const result = await runStep(page, plan.steps[i], i, outputDir);
      stepResults.push(result);
      if (!result.ok) {
        // We continue executing remaining steps so assertions / further snapshots
        // still get a chance to capture state. But the run is marked failed.
        status = "fail";
      }
    }
    if (plan.assertions && plan.assertions.length > 0) {
      assertions = await evaluateAssertions(page, plan.assertions, consoleEvents);
      if (assertions.some((entry) => !entry.passed)) {
        status = "fail";
      }
    }
  } catch (error) {
    status = "error";
    errorMessage = error instanceof Error ? error.message : String(error);
  } finally {
    await context.close();
    await browser.close();
  }

  return {
    scenario_id: plan.scenario_id,
    query: plan.query,
    target,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    status,
    steps: stepResults,
    assertions,
    error: errorMessage,
  };
}
