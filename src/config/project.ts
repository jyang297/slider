import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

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
        return { config, configPath: candidate, rootDir: dir };
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return { config: {}, configPath: null, rootDir: cwd };
}

export function resolveAgainstRoot(rootDir: string, value: string | undefined): string | undefined {
  if (!value) return undefined;
  return path.isAbsolute(value) ? value : path.resolve(rootDir, value);
}
