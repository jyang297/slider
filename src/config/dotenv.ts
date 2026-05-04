import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

// Standard convention: `.env.local` overrides `.env`. To enforce that with our
// "do-not-override-existing" policy, we load `.env.local` first.
const DOTENV_FILES = [".env.local", ".env"];

export interface DotenvLoadResult {
  loadedFiles: string[];
  entriesLoaded: number;
}

interface ParsedLine {
  key: string;
  value: string;
}

function parseDotenvLine(rawLine: string): ParsedLine | null {
  const line = rawLine.trim();
  if (!line || line.startsWith("#")) return null;
  const eq = line.indexOf("=");
  if (eq <= 0) return null;
  const key = line.slice(0, eq).trim();
  if (!key) return null;
  let value = line.slice(eq + 1).trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return { key, value };
}

export async function loadDotenvFromRoot(rootDir: string): Promise<DotenvLoadResult> {
  const result: DotenvLoadResult = { loadedFiles: [], entriesLoaded: 0 };
  for (const fileName of DOTENV_FILES) {
    const filePath = path.join(rootDir, fileName);
    if (!existsSync(filePath)) continue;
    let content: string;
    try {
      content = await readFile(filePath, "utf-8");
    } catch {
      continue;
    }
    let entriesFromThisFile = 0;
    for (const rawLine of content.split(/\r?\n/)) {
      const parsed = parseDotenvLine(rawLine);
      if (!parsed) continue;
      // Don't override already-set env (shell env wins; earlier .env files in
      // this loop also win, since `.env.local` runs first).
      if (process.env[parsed.key] !== undefined) continue;
      process.env[parsed.key] = parsed.value;
      entriesFromThisFile += 1;
    }
    if (entriesFromThisFile > 0) {
      result.loadedFiles.push(filePath);
      result.entriesLoaded += entriesFromThisFile;
    }
  }
  return result;
}
