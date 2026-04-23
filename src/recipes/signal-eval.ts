import type { Page } from "playwright";

import type { Recipe, SignalRule } from "./contract.js";

async function firstVisibleSelector(page: Page, selectors: string[]): Promise<string | null> {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if (await locator.isVisible().catch(() => false)) {
      return selector;
    }
  }
  return null;
}

async function evaluateRule(page: Page, rule: SignalRule, selectors: Record<string, string[]>): Promise<boolean> {
  const group = selectors[rule.selector];
  if (!group) {
    return false;
  }
  const visibleSelector = await firstVisibleSelector(page, group);
  if (rule.kind === "visible") {
    return visibleSelector !== null;
  }
  if (rule.kind === "enabled") {
    if (!visibleSelector) return false;
    return await page.locator(visibleSelector).first().isEnabled().catch(() => false);
  }
  if (rule.kind === "disabled") {
    if (!visibleSelector) return false;
    const enabled = await page.locator(visibleSelector).first().isEnabled().catch(() => false);
    return !enabled;
  }
  if (rule.kind === "bbox_off_center") {
    if (!visibleSelector) return false;
    const bbox = await page.locator(visibleSelector).first().boundingBox();
    const viewport = page.viewportSize();
    if (!bbox || !viewport) return false;
    const center = bbox.x + bbox.width / 2;
    const delta = Math.abs(center - viewport.width / 2);
    return bbox.x < 0 || delta > viewport.width * rule.tolerance;
  }
  return false;
}

export async function evaluateSignals(page: Page, recipe: Recipe): Promise<string[]> {
  const signals: string[] = [];
  for (const [name, rule] of Object.entries(recipe.signals)) {
    if (await evaluateRule(page, rule, recipe.selectors)) {
      signals.push(name);
    }
  }
  return signals;
}

export async function visibleModalEntries(
  page: Page,
  recipe: Recipe,
): Promise<Array<{ name: string; selector: string }>> {
  const entries: Array<{ name: string; selector: string }> = [];
  for (const tracked of recipe.tracked_modals) {
    const group = recipe.selectors[tracked.selector] ?? [];
    for (const selector of group) {
      const locator = page.locator(selector).first();
      if (await locator.isVisible().catch(() => false)) {
        entries.push({ name: tracked.name, selector });
      }
    }
  }
  return entries;
}

export async function trackedElementBboxes(
  page: Page,
  recipe: Recipe,
): Promise<Array<{ name: string; selector: string; bbox: [number, number, number, number] }>> {
  const results: Array<{ name: string; selector: string; bbox: [number, number, number, number] }> = [];
  for (const tracked of recipe.tracked_bboxes) {
    const group = recipe.selectors[tracked.selector] ?? [];
    const selector = await firstVisibleSelector(page, group);
    if (!selector) continue;
    const bbox = await page.locator(selector).first().boundingBox();
    if (!bbox) continue;
    results.push({
      name: tracked.name,
      selector,
      bbox: [bbox.x, bbox.y, bbox.width, bbox.height],
    });
  }
  return results;
}

export { firstVisibleSelector };
