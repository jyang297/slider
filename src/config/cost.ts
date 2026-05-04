import { appendFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { VLMUsage } from "../probes/vlm/client.js";

// Cost telemetry. Written to ~/.uiprobe/cost-log.jsonl as it accrues; viewed
// via `uiprobe cost`. Never goes to stdout/stderr — agents calling uiprobe
// don't see this. Humans summarize on demand.
//
// Pricing is best-effort and approximate. Models change pricing all the time;
// when in doubt the user should check their provider dashboard.

interface PricingRow {
  input_per_1m: number;
  output_per_1m: number;
}

// USD per 1M tokens, current as of late 2025 / early 2026 (rounded). Treat as estimates.
const PRICING: Record<string, PricingRow> = {
  // Anthropic
  "anthropic:claude-opus-4-7": { input_per_1m: 15, output_per_1m: 75 },
  "anthropic:claude-sonnet-4-6": { input_per_1m: 3, output_per_1m: 15 },
  "anthropic:claude-haiku-4-5": { input_per_1m: 0.25, output_per_1m: 1.25 },
  "anthropic:claude-haiku-4-5-20251001": { input_per_1m: 0.25, output_per_1m: 1.25 },

  // OpenAI
  "openai:gpt-5": { input_per_1m: 2.5, output_per_1m: 10 },
  "openai:gpt-5-mini": { input_per_1m: 0.25, output_per_1m: 2 },
  "openai:gpt-5-nano": { input_per_1m: 0.05, output_per_1m: 0.4 },
  "openai:gpt-4o": { input_per_1m: 2.5, output_per_1m: 10 },
  "openai:gpt-4o-mini": { input_per_1m: 0.15, output_per_1m: 0.6 },

  // OpenRouter pricing depends on the underlying model; we look up by suffix.
  // Caller passes openrouter:openai/gpt-4o-mini → we strip the "openai/" prefix.
};

export function pricingFor(provider: string, model: string): PricingRow | null {
  if (provider === "openrouter") {
    // Strip the routing prefix and try the underlying model.
    const slash = model.indexOf("/");
    const inner = slash !== -1 ? model.slice(slash + 1) : model;
    // Try as openai:..., anthropic:..., google:...
    return PRICING[`openai:${inner}`] ?? PRICING[`anthropic:${inner}`] ?? null;
  }
  return PRICING[`${provider}:${model}`] ?? null;
}

export function estimateUsd(provider: string, model: string, usage: VLMUsage | null): number | null {
  if (!usage) return null;
  const row = pricingFor(provider, model);
  if (!row) return null;
  const inUsd = (usage.input_tokens * row.input_per_1m) / 1_000_000;
  const outUsd = (usage.output_tokens * row.output_per_1m) / 1_000_000;
  return Number((inUsd + outUsd).toFixed(6));
}

function costLogDir(): string {
  return path.join(os.homedir(), ".uiprobe");
}

function costLogPath(): string {
  return path.join(costLogDir(), "cost-log.jsonl");
}

export interface CostLogEntry {
  ts: string;
  cmd: string;
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  estimated_usd: number | null;
  context: Record<string, string | number | null | undefined>;
}

export async function recordCost(entry: Omit<CostLogEntry, "ts">): Promise<void> {
  // Costs are private to the user; never print to stdout/stderr from here.
  const dir = costLogDir();
  await mkdir(dir, { recursive: true });
  const line = `${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`;
  await appendFile(costLogPath(), line, "utf-8").catch(() => {
    // Costs are best-effort. If we can't write, swallow — the user's run is more important.
  });
}

export interface CostRecordInput {
  cmd: string;
  provider: string;
  model: string;
  usage: VLMUsage | null;
  context?: Record<string, string | number | null | undefined>;
}

export async function recordVlmUsage(input: CostRecordInput): Promise<void> {
  if (!input.usage) return;
  await recordCost({
    cmd: input.cmd,
    provider: input.provider,
    model: input.model,
    input_tokens: input.usage.input_tokens,
    output_tokens: input.usage.output_tokens,
    estimated_usd: estimateUsd(input.provider, input.model, input.usage),
    context: input.context ?? {},
  });
}

export function getCostLogPath(): string {
  return costLogPath();
}
