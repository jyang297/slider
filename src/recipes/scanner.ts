import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const SCANNED_EXTS = new Set([".tsx", ".jsx", ".html", ".htm"]);
const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".turbo",
  ".vercel",
  ".uiprobe",
  "dist",
  "build",
  ".git",
]);

const ATTR_RE =
  /data-uiprobe\s*=\s*(?:"([^"]+)"|'([^']+)'|\{\s*["']([^"']+)["']\s*\})/g;

export interface DiscoveredSurface {
  name: string;
  files: string[];
}

async function* walkFiles(root: string): AsyncGenerator<string> {
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith(".") && !entry.name.match(/^\.[a-z0-9_-]+$/i)) continue;
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      yield* walkFiles(full);
    } else if (entry.isFile() && SCANNED_EXTS.has(path.extname(entry.name).toLowerCase())) {
      yield full;
    }
  }
}

async function scanSingleFile(filePath: string, accumulator: Map<string, Set<string>>): Promise<void> {
  const ext = path.extname(filePath).toLowerCase();
  if (!SCANNED_EXTS.has(ext)) return;
  let content: string;
  try {
    content = await readFile(filePath, "utf-8");
  } catch {
    return;
  }
  for (const match of content.matchAll(ATTR_RE)) {
    const name = match[1] ?? match[2] ?? match[3];
    if (!name) continue;
    if (!accumulator.has(name)) {
      accumulator.set(name, new Set());
    }
    accumulator.get(name)!.add(filePath);
  }
}

export async function scanSourceForSurfaces(roots: string[]): Promise<DiscoveredSurface[]> {
  const found = new Map<string, Set<string>>();
  for (const root of roots) {
    if (!existsSync(root)) continue;
    for await (const file of walkFiles(root)) {
      await scanSingleFile(file, found);
    }
  }
  return [...found.entries()]
    .map(([name, fileSet]) => ({ name, files: [...fileSet].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function scanFilesForSurfaces(filePaths: string[]): Promise<DiscoveredSurface[]> {
  const found = new Map<string, Set<string>>();
  for (const filePath of filePaths) {
    if (!existsSync(filePath)) continue;
    await scanSingleFile(filePath, found);
  }
  return [...found.entries()]
    .map(([name, fileSet]) => ({ name, files: [...fileSet].sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
