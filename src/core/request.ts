import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

import type { ReviewRequest } from "../models.js";

const execFileAsync = promisify(execFile);

function takeFlag(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  if (index === -1 || index === args.length - 1) {
    return undefined;
  }
  return args[index + 1];
}

function requiredFlag(args: string[], name: string): string {
  const value = takeFlag(args, name);
  if (!value) {
    throw new Error(`missing required flag: ${name}`);
  }
  return value;
}

async function resolveSinceRef(ref: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("git", ["log", `${ref}..HEAD`, "--pretty=%s"], {
      cwd: process.cwd(),
    });
    const subjects = stdout.split("\n").map((line) => line.trim()).filter(Boolean);
    if (subjects.length === 0) {
      return null;
    }
    return subjects.join("; ");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[uiprobe] --since ${ref} failed: ${message}`);
    return null;
  }
}

export async function parseReviewRequest(args: string[]): Promise<ReviewRequest> {
  const target = requiredFlag(args, "--target");
  const journey = requiredFlag(args, "--journey");
  const focus = requiredFlag(args, "--focus")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const deckId = requiredFlag(args, "--deck");
  const recipeId = takeFlag(args, "--recipe") ?? deckId;
  const sessionFocus = args
    .flatMap((arg, index) => (arg === "--session-focus" && args[index + 1] ? [args[index + 1]] : []))
    .map((item) => item.trim())
    .filter(Boolean);
  const outputDir = takeFlag(args, "--output") ?? path.resolve(process.cwd(), ".uiprobe", "runs", "latest");
  const viewportMode = takeFlag(args, "--viewport-mode") ?? "desktop_and_mobile";

  const changeSummaryFlag = takeFlag(args, "--change-summary");
  const sinceRef = takeFlag(args, "--since");
  let recentChange: ReviewRequest["recentChange"] = { summary: null, source: null };
  if (changeSummaryFlag && changeSummaryFlag.trim()) {
    recentChange = { summary: changeSummaryFlag.trim(), source: "cli" };
  } else if (sinceRef) {
    const summary = await resolveSinceRef(sinceRef);
    if (summary) {
      recentChange = { summary, source: "git" };
    }
  }

  const modelFlag = takeFlag(args, "--model") ?? null;

  return {
    target,
    journey,
    focus,
    deckId,
    recipeId,
    sessionFocus,
    outputDir,
    viewportMode,
    recentChange,
    modelFlag,
  };
}
