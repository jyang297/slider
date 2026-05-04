import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { loadDotenvFromRoot, type DotenvLoadResult } from "./dotenv.js";

const CONFIG_FILES = ["uiprobe.config.json"];
const MAX_WALK_UP = 12;

export interface ProjectConfig {
  deck?: string;
  recipe?: string;
  decks_root?: string;
  recipes_root?: string;
  source_root?: string;
}

export interface LoadedProjectConfig {
  config: ProjectConfig;
  configPath: string | null;
  rootDir: string;
  dotenv: DotenvLoadResult;
}

async function readJson(filePath: string): Promise<ProjectConfig> {
  const content = await readFile(filePath, "utf-8");
  return JSON.parse(content) as ProjectConfig;
}

export async function loadProjectConfig(cwd: string): Promise<LoadedProjectConfig> {
  let dir = cwd;
  for (let step = 0; step < MAX_WALK_UP; step += 1) {
    for (const fileName of CONFIG_FILES) {
      const candidate = path.join(dir, fileName);
      if (existsSync(candidate)) {
        const config = await readJson(candidate);
        const dotenv = await loadDotenvFromRoot(dir);
        return { config, configPath: candidate, rootDir: dir, dotenv };
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  // No config — still try .env in cwd so users can ramp up without a config file.
  const dotenv = await loadDotenvFromRoot(cwd);
  return { config: {}, configPath: null, rootDir: cwd, dotenv };
}

export function resolveAgainstRoot(rootDir: string, value: string | undefined): string | undefined {
  if (!value) return undefined;
  return path.isAbsolute(value) ? value : path.resolve(rootDir, value);
}
