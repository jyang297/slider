import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

import type { CostLogEntry } from "../config/cost.js";
import { getCostLogPath } from "../config/cost.js";

function usage(): void {
  console.error("Usage: uiprobe cost [--since <ISO-date|today|week>] [--by <model|cmd|day>] [--raw]");
  console.error("");
  console.error("Summarises VLM call cost from ~/.uiprobe/cost-log.jsonl. Cost data is private");
  console.error("to you and never gets emitted to stdout/stderr by any other uiprobe command,");
  console.error("so it doesn't pollute an agent's call output.");
}

function takeFlag(args: string[], name: string): string | null {
  const idx = args.indexOf(name);
  return idx !== -1 && idx < args.length - 1 ? args[idx + 1] : null;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

function parseSince(value: string | null): Date | null {
  if (!value) return null;
  if (value === "today") {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }
  if (value === "week") {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    d.setHours(0, 0, 0, 0);
    return d;
  }
  if (value === "month") {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d;
  }
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) {
    throw new Error(`invalid --since value: ${value}`);
  }
  return parsed;
}

async function readEntries(since: Date | null): Promise<CostLogEntry[]> {
  const filePath = getCostLogPath();
  if (!existsSync(filePath)) return [];
  const raw = await readFile(filePath, "utf-8");
  const entries: CostLogEntry[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line) as CostLogEntry;
      if (since && new Date(entry.ts) < since) continue;
      entries.push(entry);
    } catch {
      // skip malformed lines
    }
  }
  return entries;
}

interface Bucket {
  count: number;
  in_tokens: number;
  out_tokens: number;
  estimated_usd_total: number;
  estimated_usd_known: number;
  unpriced_calls: number;
}

function emptyBucket(): Bucket {
  return {
    count: 0,
    in_tokens: 0,
    out_tokens: 0,
    estimated_usd_total: 0,
    estimated_usd_known: 0,
    unpriced_calls: 0,
  };
}

function aggregate(entries: CostLogEntry[], by: "model" | "cmd" | "day"): Map<string, Bucket> {
  const out = new Map<string, Bucket>();
  for (const entry of entries) {
    let key: string;
    if (by === "model") key = `${entry.provider}:${entry.model}`;
    else if (by === "cmd") key = entry.cmd;
    else key = entry.ts.slice(0, 10);
    const bucket = out.get(key) ?? emptyBucket();
    bucket.count += 1;
    bucket.in_tokens += entry.input_tokens;
    bucket.out_tokens += entry.output_tokens;
    if (entry.estimated_usd != null) {
      bucket.estimated_usd_total += entry.estimated_usd;
      bucket.estimated_usd_known += entry.estimated_usd;
    } else {
      bucket.unpriced_calls += 1;
    }
    out.set(key, bucket);
  }
  return out;
}

function formatUsd(value: number): string {
  if (value === 0) return "$0";
  if (value < 0.01) return `$${value.toFixed(4)}`;
  if (value < 1) return `$${value.toFixed(3)}`;
  return `$${value.toFixed(2)}`;
}

function printTable(title: string, buckets: Map<string, Bucket>): void {
  console.log(`\n${title}`);
  if (buckets.size === 0) {
    console.log("  (no entries)");
    return;
  }
  const sorted = [...buckets.entries()].sort(([, a], [, b]) => b.estimated_usd_total - a.estimated_usd_total);
  const headers = ["key", "calls", "in tokens", "out tokens", "est. cost"];
  const rows = sorted.map(([key, bucket]) => [
    key,
    String(bucket.count),
    bucket.in_tokens.toLocaleString(),
    bucket.out_tokens.toLocaleString(),
    formatUsd(bucket.estimated_usd_total) + (bucket.unpriced_calls > 0 ? `  (+${bucket.unpriced_calls} unpriced)` : ""),
  ]);
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((row) => row[i].length)));
  const fmt = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join("  ");
  console.log(`  ${fmt(headers)}`);
  console.log(`  ${widths.map((w) => "-".repeat(w)).join("  ")}`);
  for (const row of rows) console.log(`  ${fmt(row)}`);
}

export async function costCommand(args: string[]): Promise<void> {
  if (hasFlag(args, "--help") || hasFlag(args, "-h")) {
    usage();
    return;
  }
  const since = parseSince(takeFlag(args, "--since"));
  const by = (takeFlag(args, "--by") ?? "all") as "model" | "cmd" | "day" | "all";
  const raw = hasFlag(args, "--raw");

  const entries = await readEntries(since);

  if (raw) {
    for (const entry of entries) console.log(JSON.stringify(entry));
    return;
  }

  if (entries.length === 0) {
    console.log("(no cost data yet — nothing recorded since `uiprobe judge` / `uiprobe ask` / `uiprobe review` last fired a model call)");
    console.log(`log path: ${getCostLogPath()}`);
    return;
  }

  const total = entries.reduce<Bucket>((acc, entry) => {
    acc.count += 1;
    acc.in_tokens += entry.input_tokens;
    acc.out_tokens += entry.output_tokens;
    if (entry.estimated_usd != null) {
      acc.estimated_usd_total += entry.estimated_usd;
      acc.estimated_usd_known += entry.estimated_usd;
    } else {
      acc.unpriced_calls += 1;
    }
    return acc;
  }, emptyBucket());

  const sinceLabel = since ? ` since ${since.toISOString().slice(0, 10)}` : "";
  console.log(`uiprobe cost summary${sinceLabel}`);
  console.log(
    `  total: ${total.count} calls · ` +
      `${total.in_tokens.toLocaleString()} input + ${total.out_tokens.toLocaleString()} output tokens · ` +
      `est. ${formatUsd(total.estimated_usd_total)}` +
      (total.unpriced_calls > 0 ? ` (${total.unpriced_calls} call${total.unpriced_calls === 1 ? "" : "s"} not priced — model not in pricing table)` : ""),
  );

  if (by === "all" || by === "model") printTable("by model:", aggregate(entries, "model"));
  if (by === "all" || by === "cmd") printTable("by command:", aggregate(entries, "cmd"));
  if (by === "all" || by === "day") printTable("by day:", aggregate(entries, "day"));

  console.log(`\nlog: ${getCostLogPath()}`);
  console.log("estimates use a static pricing table; consult your provider for billing reality.");
}
