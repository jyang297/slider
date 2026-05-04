import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { SlideDefinition } from "../models.js";
import { saveKnownSurfaces } from "../decks/surfaces.js";
import { getCostLogPath } from "../config/cost.js";
import type { CostLogEntry } from "../config/cost.js";
import {
  deleteScenario,
  listScenarios,
  loadScenarioRaw,
  saveScenarioRaw,
} from "../scenarios/store.js";
import { parseSkill } from "../scenarios/skill.js";
import { buildAnnotateTargets, resolveScreenshotPath } from "./annotate.js";
import { loadLatestRun, readUiState, resolveUiPaths, type UiPaths } from "./state.js";
import { loadRecipe } from "../recipes/store.js";
import { loadKnownSurfaces } from "../decks/surfaces.js";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".map": "application/json; charset=utf-8",
};

interface SlidesPatch {
  speaker_notes?: string[];
  special_checks?: string[];
  expected_outcome?: string;
}

function packagedWebDir(): string {
  const here = fileURLToPath(import.meta.url);
  return path.resolve(path.dirname(here), "..", "..", "web", "dist");
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  const raw = Buffer.concat(chunks).toString("utf-8");
  return JSON.parse(raw) as T;
}

function send(res: ServerResponse, status: number, body: unknown, contentType = "application/json"): void {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "content-type": contentType,
    "cache-control": "no-store",
  });
  res.end(payload);
}

async function serveStatic(req: IncomingMessage, res: ServerResponse, webDir: string): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost");
  let filePath = path.join(webDir, url.pathname);
  if (url.pathname === "/" || !path.extname(filePath)) {
    filePath = path.join(webDir, "index.html");
  }
  if (!filePath.startsWith(webDir) || !existsSync(filePath)) {
    return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "content-type": MIME[ext] ?? "application/octet-stream",
    "cache-control": "no-store",
  });
  createReadStream(filePath).pipe(res);
  return true;
}

async function handleSlidePatch(
  paths: UiPaths,
  slideId: string,
  patch: SlidesPatch,
): Promise<{ slides: SlideDefinition[] }> {
  const slidesPath = path.join(paths.deckRoot, paths.deckId, "slides.json");
  const raw = await readFile(slidesPath, "utf-8");
  const slides = JSON.parse(raw) as SlideDefinition[];
  const slide = slides.find((entry) => entry.slide_id === slideId);
  if (!slide) {
    throw new Error(`slide '${slideId}' not found in deck '${paths.deckId}'`);
  }
  if (patch.speaker_notes !== undefined) slide.speaker_notes = patch.speaker_notes;
  if (patch.special_checks !== undefined) slide.special_checks = patch.special_checks;
  if (patch.expected_outcome !== undefined) slide.expected_outcome = patch.expected_outcome;
  await writeFile(slidesPath, `${JSON.stringify(slides, null, 2)}\n`, "utf-8");
  return { slides };
}

async function handleSlideAdd(
  paths: UiPaths,
  body: { slide_id: string; route_pattern: string; title?: string; surface_type?: string },
): Promise<{ slides: SlideDefinition[] }> {
  const slidesPath = path.join(paths.deckRoot, paths.deckId, "slides.json");
  const raw = await readFile(slidesPath, "utf-8");
  const slides = JSON.parse(raw) as SlideDefinition[];
  if (slides.some((entry) => entry.slide_id === body.slide_id)) {
    throw new Error(`slide '${body.slide_id}' already exists in deck '${paths.deckId}'`);
  }
  const newSlide: SlideDefinition = {
    slide_id: body.slide_id,
    deck_id: paths.deckId,
    surface_type: body.surface_type ?? "page",
    route_pattern: body.route_pattern,
    surface_id: body.slide_id,
    title: body.title ?? body.slide_id,
    expected_outcome: "",
    journey_refs: [],
    target_elements: [],
    speaker_notes: [],
    special_checks: [],
    recent_changes: [],
    known_risks: [],
  };
  slides.push(newSlide);
  await writeFile(slidesPath, `${JSON.stringify(slides, null, 2)}\n`, "utf-8");
  return { slides };
}

async function handleSlideDelete(
  paths: UiPaths,
  slideId: string,
): Promise<{ removed: boolean; slides: SlideDefinition[] }> {
  const slidesPath = path.join(paths.deckRoot, paths.deckId, "slides.json");
  const raw = await readFile(slidesPath, "utf-8");
  const slides = JSON.parse(raw) as SlideDefinition[];
  const idx = slides.findIndex((entry) => entry.slide_id === slideId);
  if (idx === -1) return { removed: false, slides };
  slides.splice(idx, 1);
  await writeFile(slidesPath, `${JSON.stringify(slides, null, 2)}\n`, "utf-8");
  return { removed: true, slides };
}

interface CostBucket {
  count: number;
  in_tokens: number;
  out_tokens: number;
  estimated_usd: number;
  unpriced_calls: number;
}

interface CostSummary {
  log_path: string;
  windows: Record<"day" | "week" | "month" | "all", CostBucket>;
  by_model: Array<{ key: string; bucket: CostBucket }>;
  by_command: Array<{ key: string; bucket: CostBucket }>;
  recent: CostLogEntry[];
}

function emptyBucket(): CostBucket {
  return { count: 0, in_tokens: 0, out_tokens: 0, estimated_usd: 0, unpriced_calls: 0 };
}

function addToBucket(bucket: CostBucket, entry: CostLogEntry): void {
  bucket.count += 1;
  bucket.in_tokens += entry.input_tokens;
  bucket.out_tokens += entry.output_tokens;
  if (entry.estimated_usd != null) {
    bucket.estimated_usd += entry.estimated_usd;
  } else {
    bucket.unpriced_calls += 1;
  }
}

async function readCostSummary(sinceParam: string | null): Promise<CostSummary> {
  const logPath = getCostLogPath();
  const summary: CostSummary = {
    log_path: logPath,
    windows: { day: emptyBucket(), week: emptyBucket(), month: emptyBucket(), all: emptyBucket() },
    by_model: [],
    by_command: [],
    recent: [],
  };
  if (!existsSync(logPath)) return summary;

  const raw = await readFile(logPath, "utf-8");
  const entries: CostLogEntry[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      entries.push(JSON.parse(line) as CostLogEntry);
    } catch {
      // skip malformed
    }
  }

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const sinceTs = sinceParam ? new Date(sinceParam).getTime() : 0;
  const byModel = new Map<string, CostBucket>();
  const byCommand = new Map<string, CostBucket>();

  for (const entry of entries) {
    const ts = new Date(entry.ts).getTime();
    if (sinceTs && ts < sinceTs) continue;
    addToBucket(summary.windows.all, entry);
    if (now - ts <= dayMs) addToBucket(summary.windows.day, entry);
    if (now - ts <= 7 * dayMs) addToBucket(summary.windows.week, entry);
    if (now - ts <= 31 * dayMs) addToBucket(summary.windows.month, entry);
    const modelKey = `${entry.provider}:${entry.model}`;
    const modelBucket = byModel.get(modelKey) ?? emptyBucket();
    addToBucket(modelBucket, entry);
    byModel.set(modelKey, modelBucket);
    const cmdBucket = byCommand.get(entry.cmd) ?? emptyBucket();
    addToBucket(cmdBucket, entry);
    byCommand.set(entry.cmd, cmdBucket);
  }

  summary.by_model = [...byModel.entries()]
    .map(([key, bucket]) => ({ key, bucket }))
    .sort((a, b) => b.bucket.estimated_usd - a.bucket.estimated_usd);
  summary.by_command = [...byCommand.entries()]
    .map(([key, bucket]) => ({ key, bucket }))
    .sort((a, b) => b.bucket.estimated_usd - a.bucket.estimated_usd);

  summary.recent = entries.slice(-15).reverse();
  return summary;
}

async function generateScenarioPlan(
  paths: UiPaths,
  query: string,
  modelOverride?: string,
): Promise<{ id?: string; logs: string[]; error?: string }> {
  return new Promise((resolve) => {
    const cliArgs = ["uiprobe", "ask", query, "--dry-run"];
    if (modelOverride) cliArgs.push("--model", modelOverride);
    const child = spawn("npx", cliArgs, {
      cwd: paths.rootDir,
      env: { ...process.env, UIPROBE_NO_PROMPT: "1" },
    });
    const logs: string[] = [];
    child.stdout.on("data", (chunk: Buffer) => logs.push(chunk.toString("utf-8")));
    child.stderr.on("data", (chunk: Buffer) => logs.push(chunk.toString("utf-8")));
    child.on("close", async (code) => {
      try {
        // Find the freshly-saved scenario by reading the latest mtime in scenarios/.
        const dir = path.join(paths.deckRoot, paths.deckId, "scenarios");
        if (!existsSync(dir)) {
          return resolve({ logs, error: "no scenarios dir created — see logs" });
        }
        const entries = await readdir(dir, { withFileTypes: true });
        let latestId: string | null = null;
        let latestMtime = 0;
        for (const entry of entries) {
          if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
          const filePath = path.join(dir, entry.name);
          const stats = await stat(filePath);
          if (stats.mtimeMs > latestMtime) {
            latestMtime = stats.mtimeMs;
            latestId = entry.name.slice(0, -3);
          }
        }
        if (!latestId) {
          return resolve({ logs, error: code === 0 ? "no .md saved" : `ask exited ${code}` });
        }
        resolve({ id: latestId, logs });
      } catch (error) {
        resolve({ logs, error: error instanceof Error ? error.message : String(error) });
      }
    });
  });
}

async function createBlankScenario(
  paths: UiPaths,
  query: string,
  explicitId?: string,
): Promise<{ id?: string; error?: string }> {
  const slug = (explicitId && explicitId.trim()) || slugifyQuery(query);
  const filePath = path.join(paths.deckRoot, paths.deckId, "scenarios", `${slug}.md`);
  if (existsSync(filePath)) {
    return { error: `scenario "${slug}" already exists; pick a different id or delete the existing one` };
  }
  // Minimal valid skill.md with a single snapshot step. The user edits steps/assertions in-place.
  const template = [
    "---",
    `scenario_id: ${slug}`,
    `scenario_version: "1"`,
    `query: ${JSON.stringify(query)}`,
    `description: ""`,
    `steps:`,
    `  - kind: snapshot`,
    `    label: baseline`,
    `assertions: []`,
    "---",
    "",
    `# ${slug}`,
    "",
    `> ${query}`,
    "",
    "## Notes",
    "",
    "Edit the frontmatter above to describe what to test. Common starting points:",
    "",
    "- Add `steps[]` entries: click, type, upload_image, wait_visible, press_key, snapshot",
    "- Add `assertions[]`: selector_visible, text_contains, console_includes",
    "",
    "## Why this scenario exists",
    "",
    "(Free-form prose. Surviving across re-runs.)",
    "",
  ].join("\n");
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, template, "utf-8");
  return { id: slug };
}

function slugifyQuery(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "scenario"
  );
}

async function runScenarioById(
  paths: UiPaths,
  scenarioId: string,
): Promise<{ result?: unknown; logs: string[]; error?: string }> {
  return new Promise((resolve) => {
    const child = spawn("npx", ["uiprobe", "ask", "--scenario", scenarioId], {
      cwd: paths.rootDir,
      env: { ...process.env, UIPROBE_NO_PROMPT: "1" },
    });
    const logs: string[] = [];
    child.stdout.on("data", (chunk: Buffer) => logs.push(chunk.toString("utf-8")));
    child.stderr.on("data", (chunk: Buffer) => logs.push(chunk.toString("utf-8")));
    child.on("close", async (code) => {
      try {
        // Find the most recent scenario-result.json for this scenario.
        const runsDir = path.join(paths.rootDir, ".uiprobe", "runs");
        if (!existsSync(runsDir)) {
          return resolve({ logs, error: "scenario ran but no .uiprobe/runs/ directory exists" });
        }
        const dirs = (await readdir(runsDir, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory() && entry.name.startsWith(`ask-${scenarioId}-`))
          .map((entry) => path.join(runsDir, entry.name));
        let latestPath: string | null = null;
        let latestMtime = 0;
        for (const dir of dirs) {
          const candidate = path.join(dir, "scenario-result.json");
          if (!existsSync(candidate)) continue;
          const stats = await stat(candidate);
          if (stats.mtimeMs > latestMtime) {
            latestMtime = stats.mtimeMs;
            latestPath = candidate;
          }
        }
        if (!latestPath) {
          return resolve({
            logs,
            error: code === 0 ? "scenario ran but no result was saved" : `scenario exited ${code}`,
          });
        }
        const result = JSON.parse(await readFile(latestPath, "utf-8")) as unknown;
        resolve({ result, logs });
      } catch (error) {
        resolve({ logs, error: error instanceof Error ? error.message : String(error) });
      }
    });
  });
}

async function runJudge(
  paths: UiPaths,
  query: string,
  modelOverride?: string,
): Promise<{ result?: unknown; logs: string[]; error?: string }> {
  const cliArgs = ["uiprobe", "judge", query];
  if (modelOverride) cliArgs.push("--model", modelOverride);
  return new Promise((resolve) => {
    const child = spawn("npx", cliArgs, {
      cwd: paths.rootDir,
      env: { ...process.env, UIPROBE_NO_PROMPT: "1" },
    });
    const logs: string[] = [];
    child.stdout.on("data", (chunk: Buffer) => logs.push(chunk.toString("utf-8")));
    child.stderr.on("data", (chunk: Buffer) => logs.push(chunk.toString("utf-8")));
    child.on("close", async () => {
      try {
        const runsDir = path.join(paths.rootDir, ".uiprobe", "runs");
        if (!existsSync(runsDir)) {
          return resolve({ logs, error: "no runs found — run `uiprobe review` first" });
        }
        // Find the most recent judge-*.json across all run dirs.
        const dirs = (await readdir(runsDir, { withFileTypes: true }))
          .filter((entry) => entry.isDirectory())
          .map((entry) => path.join(runsDir, entry.name));
        let latestPath: string | null = null;
        let latestMtime = 0;
        for (const dir of dirs) {
          const entries = (await readdir(dir, { withFileTypes: true })).filter(
            (e) => e.isFile() && e.name.startsWith("judge-") && e.name.endsWith(".json"),
          );
          for (const entry of entries) {
            const filePath = path.join(dir, entry.name);
            const stats = await stat(filePath);
            if (stats.mtimeMs > latestMtime) {
              latestMtime = stats.mtimeMs;
              latestPath = filePath;
            }
          }
        }
        if (!latestPath) {
          return resolve({ logs, error: "judge ran but no judge-*.json was produced — see logs" });
        }
        const json = JSON.parse(await readFile(latestPath, "utf-8")) as unknown;
        resolve({ result: json, logs });
      } catch (error) {
        resolve({ logs, error: error instanceof Error ? error.message : String(error) });
      }
    });
  });
}

function reviewArgs(
  deckId: string,
  options: { headed?: boolean; interactive?: boolean; mobile?: boolean },
): string[] {
  const args = ["uiprobe", "review", deckId];
  if (options.interactive) args.push("--interactive");
  else if (options.headed) args.push("--headed");
  if (options.mobile) args.push("--mobile");
  return args;
}

function streamReview(
  req: IncomingMessage,
  res: ServerResponse,
  paths: UiPaths,
  url: URL,
): void {
  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-store",
    connection: "keep-alive",
  });
  const send = (event: string, data: unknown): void => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };
  const headed = url.searchParams.get("headed") === "1";
  const interactive = url.searchParams.get("interactive") === "1";
  const mobile = url.searchParams.get("mobile") === "1";
  const args = reviewArgs(paths.deckId, { headed, interactive, mobile });
  // Interactive mode needs the prompts to actually run, so don't suppress them.
  const env = { ...process.env };
  if (!interactive) env.UIPROBE_NO_PROMPT = "1";
  const child = spawn("npx", args, {
    cwd: paths.rootDir,
    env,
  });
  child.stdout.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString("utf-8").split(/\r?\n/)) {
      if (line) send("log", { stream: "stdout", line });
    }
  });
  child.stderr.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString("utf-8").split(/\r?\n/)) {
      if (line) send("log", { stream: "stderr", line });
    }
  });
  child.on("close", async (code) => {
    try {
      const state = await readUiState(paths);
      send("done", { exitCode: code, latestRun: state.latestRun });
    } catch (error) {
      send("done", { exitCode: code, error: String(error) });
    }
    res.end();
  });
  req.on("close", () => {
    if (!child.killed) child.kill("SIGTERM");
  });
}

async function handle(req: IncomingMessage, res: ServerResponse, webDir: string): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const method = req.method ?? "GET";
  // Re-resolve every request so `uiprobe use <deck>` (writing to uiprobe.config.json)
  // takes effect without a server restart. The cost is one tiny file read per
  // API call; static assets short-circuit before this resolution.
  if (!url.pathname.startsWith("/api/")) {
    if (await serveStatic(req, res, webDir)) return;
    send(res, 404, { error: `not found: ${url.pathname}` });
    return;
  }
  const paths = await resolveUiPaths();

  if (url.pathname === "/api/state" && method === "GET") {
    const state = await readUiState(paths);
    return send(res, 200, state);
  }

  if (url.pathname.startsWith("/api/slides/") && method === "PUT") {
    const slideId = decodeURIComponent(url.pathname.slice("/api/slides/".length));
    const patch = await readJsonBody<SlidesPatch>(req);
    const result = await handleSlidePatch(paths, slideId, patch);
    return send(res, 200, result);
  }

  if (url.pathname === "/api/slides" && method === "POST") {
    const body = await readJsonBody<{
      slide_id: string;
      route_pattern: string;
      title?: string;
      surface_type?: string;
    }>(req);
    if (!body.slide_id || !body.route_pattern) {
      return send(res, 400, { error: "missing 'slide_id' or 'route_pattern'" });
    }
    try {
      const result = await handleSlideAdd(paths, body);
      return send(res, 200, result);
    } catch (error) {
      return send(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
  }

  if (url.pathname.startsWith("/api/slides/") && method === "DELETE") {
    const slideId = decodeURIComponent(url.pathname.slice("/api/slides/".length));
    try {
      const result = await handleSlideDelete(paths, slideId);
      return send(res, result.removed ? 200 : 404, result);
    } catch (error) {
      return send(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
  }

  if (url.pathname === "/api/known-surfaces" && method === "PUT") {
    const body = await readJsonBody<{ acknowledged: string[] }>(req);
    await saveKnownSurfaces(paths.deckRoot, paths.deckId, body.acknowledged);
    return send(res, 200, { acknowledged: body.acknowledged });
  }

  if (url.pathname === "/api/run" && (method === "GET" || method === "POST")) {
    streamReview(req, res, paths, url);
    return;
  }

  if (url.pathname === "/api/scenarios/generate" && method === "POST") {
    const body = await readJsonBody<{ query: string; model?: string }>(req);
    if (!body.query || !body.query.trim()) {
      return send(res, 400, { error: "missing 'query'" });
    }
    const result = await generateScenarioPlan(paths, body.query.trim(), body.model);
    return send(res, result.error ? 500 : 200, result);
  }

  if (url.pathname === "/api/scenarios" && method === "POST") {
    const body = await readJsonBody<{ id?: string; query: string }>(req);
    if (!body.query || !body.query.trim()) {
      return send(res, 400, { error: "missing 'query'" });
    }
    const result = await createBlankScenario(paths, body.query.trim(), body.id);
    return send(res, result.error ? 400 : 200, result);
  }

  if (url.pathname === "/api/scenarios" && method === "GET") {
    const ids = await listScenarios(paths.deckRoot, paths.deckId);
    const items = await Promise.all(
      ids.map(async (id) => {
        try {
          const raw = await loadScenarioRaw(paths.deckRoot, paths.deckId, id);
          const { plan } = parseSkill(raw);
          return {
            id,
            query: plan.query,
            description: plan.description ?? null,
            steps: plan.steps.length,
            assertions: plan.assertions?.length ?? 0,
            generated_by: plan.generated_by ?? null,
            generated_at: plan.generated_at ?? null,
          };
        } catch (error) {
          return {
            id,
            query: null,
            description: null,
            steps: 0,
            assertions: 0,
            generated_by: null,
            generated_at: null,
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    );
    return send(res, 200, { scenarios: items });
  }

  const scenarioMatch = url.pathname.match(/^\/api\/scenarios\/([^/]+)(\/run)?$/);
  if (scenarioMatch) {
    const id = decodeURIComponent(scenarioMatch[1]);
    const isRun = scenarioMatch[2] === "/run";
    if (isRun && method === "POST") {
      const result = await runScenarioById(paths, id);
      return send(res, result.error ? 500 : 200, result);
    }
    if (method === "GET") {
      try {
        const raw = await loadScenarioRaw(paths.deckRoot, paths.deckId, id);
        return send(res, 200, { id, content: raw });
      } catch (error) {
        return send(res, 404, { error: error instanceof Error ? error.message : String(error) });
      }
    }
    if (method === "PUT") {
      const body = await readJsonBody<{ content: string }>(req);
      if (typeof body.content !== "string") {
        return send(res, 400, { error: "missing 'content' string" });
      }
      try {
        const filePath = await saveScenarioRaw(paths.deckRoot, paths.deckId, id, body.content);
        return send(res, 200, { id, path: filePath });
      } catch (error) {
        return send(res, 400, { error: error instanceof Error ? error.message : String(error) });
      }
    }
    if (method === "DELETE") {
      const removed = await deleteScenario(paths.deckRoot, paths.deckId, id);
      return send(res, removed ? 200 : 404, { id, removed });
    }
  }

  if (url.pathname === "/api/cost" && method === "GET") {
    const since = url.searchParams.get("since");
    const result = await readCostSummary(since);
    return send(res, 200, result);
  }

  if (url.pathname === "/api/judge" && method === "POST") {
    const body = await readJsonBody<{ query: string; model?: string }>(req);
    if (!body.query || !body.query.trim()) {
      return send(res, 400, { error: "missing 'query'" });
    }
    const result = await runJudge(paths, body.query.trim(), body.model);
    return send(res, result.error ? 500 : 200, result);
  }

  if (url.pathname === "/api/annotate-targets" && method === "GET") {
    const recipe = await loadRecipe(paths.recipeRoot, paths.recipeId, { cwd: paths.rootDir });
    const known = new Set(await loadKnownSurfaces(paths.deckRoot, paths.deckId));
    const targets = await buildAnnotateTargets(paths, recipe, known);
    return send(res, 200, { targets });
  }

  const screenshotMatch = url.pathname.match(/^\/api\/runs\/([^/]+)\/screenshots\/([^/]+)$/);
  if (screenshotMatch && method === "GET") {
    const runDir = decodeURIComponent(screenshotMatch[1]);
    const filename = decodeURIComponent(screenshotMatch[2]);
    const filePath = resolveScreenshotPath(paths.rootDir, runDir, filename);
    if (!filePath || !existsSync(filePath)) {
      return send(res, 404, { error: "screenshot not found" });
    }
    res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
    createReadStream(filePath).pipe(res);
    return;
  }

  if (await serveStatic(req, res, webDir)) {
    return;
  }
  send(res, 404, { error: `not found: ${url.pathname}` });
}

export interface StartServerOptions {
  port: number;
  webDir?: string;
}

export async function startUiServer(options: StartServerOptions): Promise<{ port: number; close: () => Promise<void> }> {
  // Validate config + paths once at startup so we fail fast if the project isn't set up.
  await resolveUiPaths();
  const webDir = options.webDir ?? packagedWebDir();
  if (!existsSync(webDir)) {
    throw new Error(
      `web bundle not found at ${webDir}. Build it first: cd web && npm install && npm run build`,
    );
  }
  const server = createServer((req, res) => {
    handle(req, res, webDir).catch((error) => {
      console.error("[uiprobe ui] handler error:", error);
      send(res, 500, { error: error instanceof Error ? error.message : String(error) });
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(options.port, () => resolve());
  });
  return {
    port: options.port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
