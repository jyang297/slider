import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { SlideDefinition } from "../models.js";
import { saveKnownSurfaces } from "../decks/surfaces.js";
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

function reviewArgs(deckId: string, options: { headed?: boolean; interactive?: boolean }): string[] {
  const args = ["uiprobe", "review", deckId];
  if (options.interactive) args.push("--interactive");
  else if (options.headed) args.push("--headed");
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
  const args = reviewArgs(paths.deckId, { headed, interactive });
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

async function handle(req: IncomingMessage, res: ServerResponse, paths: UiPaths, webDir: string): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const method = req.method ?? "GET";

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

  if (url.pathname === "/api/known-surfaces" && method === "PUT") {
    const body = await readJsonBody<{ acknowledged: string[] }>(req);
    await saveKnownSurfaces(paths.deckRoot, paths.deckId, body.acknowledged);
    return send(res, 200, { acknowledged: body.acknowledged });
  }

  if (url.pathname === "/api/run" && (method === "GET" || method === "POST")) {
    streamReview(req, res, paths, url);
    return;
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
  const paths = await resolveUiPaths();
  const webDir = options.webDir ?? packagedWebDir();
  if (!existsSync(webDir)) {
    throw new Error(
      `web bundle not found at ${webDir}. Build it first: cd web && npm install && npm run build`,
    );
  }
  const server = createServer((req, res) => {
    handle(req, res, paths, webDir).catch((error) => {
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
