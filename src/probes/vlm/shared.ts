import { readFile } from "node:fs/promises";
import path from "node:path";

import type { Severity } from "../../models.js";
import type { VLMAnalyzeArgs, VLMJudgement } from "./client.js";

export const JUDGEMENT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "hit",
    "severity",
    "confidence",
    "finding",
    "visual_observation",
    "interaction_observation",
    "state_observation",
    "root_cause",
    "followups",
  ],
  properties: {
    hit: { type: "boolean" },
    severity: { type: "string", enum: ["critical", "high", "medium", "low"] },
    confidence: { type: "number" },
    finding: { type: "string" },
    visual_observation: { type: "string" },
    interaction_observation: { type: "string" },
    state_observation: { type: "string" },
    root_cause: { type: "string" },
    followups: { type: "array", items: { type: "string" } },
  },
} as const;

const MAX_IMAGES = 3;

export function buildSystemText(args: VLMAnalyzeArgs): string {
  const { input } = args;
  const lines: string[] = [];
  lines.push(
    "You are a UI debugger probe. You review captured browser evidence against recipe-defined checks and emit a structured judgement.",
  );
  lines.push(
    "You decide whether the check's hypothesis is observed in the evidence. If observed, set hit=true and describe it. If not observed, set hit=false and briefly justify.",
  );
  lines.push("");
  lines.push(`Deck: ${input.deck.deck_id} / slide: ${input.deck.slide_id} (${input.deck.slide_title}).`);
  if (input.deck.parent_slide_id && input.deck.parent_slide_title) {
    lines.push(
      `This slide sits inside parent slide '${input.deck.parent_slide_id}' (${input.deck.parent_slide_title}).`,
    );
  }
  lines.push(`Expected outcome: ${input.deck.expected_outcome}`);
  if (input.deck.guidance.length > 0) {
    lines.push("Deck guidance:");
    for (const item of input.deck.guidance) {
      lines.push(`- [${item.source}] ${item.value}`);
    }
  }
  if (input.deck.parent_guidance.length > 0) {
    lines.push("Parent slide guidance:");
    for (const item of input.deck.parent_guidance) {
      lines.push(`- ${item}`);
    }
  }
  if (input.recent_change.summary) {
    lines.push("");
    lines.push(`Recent change (${input.recent_change.source}): ${input.recent_change.summary}`);
  }
  return lines.join("\n");
}

export function buildUserText(args: VLMAnalyzeArgs): string {
  const { input, check } = args;
  const lines: string[] = [];
  lines.push(`Task (check_id=${input.task.check_id}): ${input.task.task_description}`);
  if (check.vlm_prompt) {
    lines.push(check.vlm_prompt);
  }
  if (input.deck.extra_guidance.length > 0) {
    lines.push("Additional deck guidance for this check:");
    for (const item of input.deck.extra_guidance) {
      lines.push(`- ${item}`);
    }
  }
  lines.push("");
  lines.push(
    `Recipe: ${input.recipe.recipe_id}@${input.recipe.recipe_version} — match kind=${input.recipe.match.kind}.`,
  );
  if (input.evidence.viewport_filter) {
    lines.push(`Viewport filter: ${input.evidence.viewport_filter}.`);
  }
  lines.push("");
  lines.push("Captured evidence (text summary per step):");
  for (const step of input.evidence.step_refs) {
    lines.push(`- ${step.step_id} (${step.viewport}): signals=[${step.observed_signals.join(", ")}]`);
    for (const box of step.element_bboxes) {
      lines.push(
        `  bbox ${box.name}: x=${box.bbox[0].toFixed(1)}, y=${box.bbox[1].toFixed(1)}, w=${box.bbox[2].toFixed(1)}, h=${box.bbox[3].toFixed(1)}`,
      );
    }
  }
  lines.push("");
  lines.push(
    "Attached images are the screenshots for the most relevant captured steps, in step order.",
  );
  lines.push(
    "Return JSON with hit/severity/confidence/finding/visual_observation/interaction_observation/state_observation/root_cause/followups. If hit=false, still populate observation fields with a brief reason why the check did not fire, and set severity=low with a matching low confidence.",
  );
  return lines.join("\n");
}

export interface CollectedImage {
  data: string;
  media_type: "image/png";
}

export async function collectImages(args: VLMAnalyzeArgs): Promise<CollectedImage[]> {
  const results: CollectedImage[] = [];
  const refs = args.input.evidence.step_refs.filter((step) => Boolean(step.screenshot_path)).slice(0, MAX_IMAGES);
  for (const ref of refs) {
    if (!ref.screenshot_path) continue;
    const absolute = path.resolve(args.outputDir, ref.screenshot_path);
    try {
      const buffer = await readFile(absolute);
      results.push({ data: buffer.toString("base64"), media_type: "image/png" });
    } catch {
      // skip unreadable screenshots; text summary still carries the signal
    }
  }
  return results;
}

export function parseJudgement(text: string): VLMJudgement | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  // Some providers wrap JSON in ```json ... ``` fences; strip if present.
  const stripped = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "")
    : trimmed;
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as Record<string, unknown>;
  const severityValue = record.severity;
  const severity: Severity =
    severityValue === "critical" || severityValue === "high" || severityValue === "medium" || severityValue === "low"
      ? severityValue
      : "low";
  const confidence = typeof record.confidence === "number" ? Math.min(1, Math.max(0, record.confidence)) : 0;
  const followups = Array.isArray(record.followups)
    ? record.followups.filter((item): item is string => typeof item === "string")
    : [];
  return {
    hit: Boolean(record.hit),
    severity,
    confidence,
    finding: typeof record.finding === "string" ? record.finding : "",
    visual_observation: typeof record.visual_observation === "string" ? record.visual_observation : "",
    interaction_observation: typeof record.interaction_observation === "string" ? record.interaction_observation : "",
    state_observation: typeof record.state_observation === "string" ? record.state_observation : "",
    root_cause: typeof record.root_cause === "string" ? record.root_cause : "unknown",
    followups,
  };
}
