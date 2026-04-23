import { chmod, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { ModelSelection } from "../models.js";

const DEFAULT_MODEL_STRING = "anthropic:claude-opus-4-7";

export function userConfigDir(): string {
  return path.join(os.homedir(), ".uiprobe");
}

function userConfigFile(): string {
  return path.join(userConfigDir(), "config.json");
}

function credentialsFile(): string {
  return path.join(userConfigDir(), "credentials.json");
}

interface UserConfigFile {
  default_model?: string;
}

interface CredentialsFile {
  anthropic_api_key?: string;
}

async function readJsonIfExists<T>(filePath: string): Promise<T | null> {
  try {
    const contents = await readFile(filePath, "utf-8");
    return JSON.parse(contents) as T;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    throw error;
  }
}

function parseModelString(input: string): { provider: string; model: string } {
  const [provider, ...rest] = input.split(":");
  const model = rest.join(":");
  if (!provider || !model) {
    throw new Error(`invalid model string "${input}" — expected "<provider>:<model-id>"`);
  }
  return { provider, model };
}

export async function resolveModelSelection(cliFlag: string | null): Promise<ModelSelection> {
  if (cliFlag) {
    const { provider, model } = parseModelString(cliFlag);
    return { provider, model, source: "cli" };
  }
  const config = await readJsonIfExists<UserConfigFile>(userConfigFile());
  if (config?.default_model) {
    const { provider, model } = parseModelString(config.default_model);
    return { provider, model, source: "config" };
  }
  const { provider, model } = parseModelString(DEFAULT_MODEL_STRING);
  return { provider, model, source: "default" };
}

function ensureCredentialsPathSafe(credentialsPath: string): void {
  const resolved = path.resolve(credentialsPath);
  const cwdResolved = path.resolve(process.cwd());
  if (resolved.startsWith(cwdResolved + path.sep) || resolved === cwdResolved) {
    throw new Error(
      `refusing to read credentials from inside project directory: ${resolved}. Store keys in ~/.uiprobe/credentials.json instead.`,
    );
  }
}

async function assertCredentialsPermissions(credentialsPath: string): Promise<void> {
  const info = await stat(credentialsPath);
  const mode = info.mode & 0o777;
  if (mode !== 0o600) {
    console.error(
      `[uiprobe] warning: ${credentialsPath} has permissions ${mode.toString(8)}; expected 600. Run: chmod 600 ${credentialsPath}`,
    );
  }
}

export interface ResolvedKey {
  key: string;
  source: "env" | "file";
}

export async function resolveApiKey(provider: string): Promise<ResolvedKey | null> {
  if (provider === "anthropic") {
    const envKey = process.env.ANTHROPIC_API_KEY;
    if (envKey && envKey.trim()) {
      return { key: envKey.trim(), source: "env" };
    }
    const credsPath = credentialsFile();
    ensureCredentialsPathSafe(credsPath);
    const creds = await readJsonIfExists<CredentialsFile>(credsPath);
    if (creds?.anthropic_api_key) {
      await assertCredentialsPermissions(credsPath);
      return { key: creds.anthropic_api_key, source: "file" };
    }
    return null;
  }
  if (provider === "openai") {
    const envKey = process.env.OPENAI_API_KEY;
    if (envKey && envKey.trim()) {
      return { key: envKey.trim(), source: "env" };
    }
    return null;
  }
  throw new Error(`unknown provider "${provider}"`);
}

export async function writeDefaultModel(modelString: string): Promise<void> {
  parseModelString(modelString);
  const dir = userConfigDir();
  await mkdir(dir, { recursive: true });
  const filePath = userConfigFile();
  const existing = (await readJsonIfExists<UserConfigFile>(filePath)) ?? {};
  const next: UserConfigFile = { ...existing, default_model: modelString };
  await writeFile(filePath, JSON.stringify(next, null, 2));
  await chmod(filePath, 0o600);
}

export async function writeApiKey(provider: string, key: string): Promise<void> {
  if (provider !== "anthropic") {
    throw new Error(`writing keys for provider "${provider}" is not supported yet`);
  }
  const dir = userConfigDir();
  await mkdir(dir, { recursive: true });
  const filePath = credentialsFile();
  const existing = (await readJsonIfExists<CredentialsFile>(filePath)) ?? {};
  const next: CredentialsFile = { ...existing, anthropic_api_key: key };
  await writeFile(filePath, JSON.stringify(next, null, 2));
  await chmod(filePath, 0o600);
}
