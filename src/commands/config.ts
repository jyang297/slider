import { stdin } from "node:process";
import {
  resolveApiKey,
  resolveModelSelection,
  userConfigDir,
  writeApiKey,
  writeDefaultModel,
} from "../config/store.js";

function usage(): void {
  console.error("Usage:");
  console.error("  uiprobe config doctor");
  console.error("  uiprobe config set-model <provider>:<model-id>");
  console.error("  uiprobe config set-key <provider>   # reads key from stdin");
}

async function readStdin(): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    stdin.setEncoding("utf-8");
    stdin.on("data", (chunk) => {
      data += chunk;
    });
    stdin.on("end", () => resolve(data));
    stdin.on("error", reject);
  });
}

export async function configCommand(args: string[]): Promise<void> {
  const [sub, ...rest] = args;
  if (!sub) {
    usage();
    process.exitCode = 1;
    return;
  }

  if (sub === "doctor") {
    const model = await resolveModelSelection(null);
    const key = await resolveApiKey(model.provider);
    console.log(`config dir: ${userConfigDir()}`);
    console.log(`model: ${model.provider}:${model.model} (source: ${model.source})`);
    if (key) {
      console.log(`api key (${model.provider}): detected, length=${key.key.length}, source=${key.source}`);
    } else {
      console.log(`api key (${model.provider}): not configured`);
      console.log(`  set env ${envVarNameFor(model.provider)} or run: uiprobe config set-key ${model.provider}`);
    }
    return;
  }

  if (sub === "set-model") {
    const value = rest[0];
    if (!value) {
      usage();
      process.exitCode = 1;
      return;
    }
    await writeDefaultModel(value);
    console.log(`default model set to ${value}`);
    return;
  }

  if (sub === "set-key") {
    const provider = rest[0];
    if (!provider) {
      usage();
      process.exitCode = 1;
      return;
    }
    console.error(`Paste the ${provider} API key and press Ctrl-D (or pipe via stdin):`);
    const raw = await readStdin();
    const key = raw.trim();
    if (!key) {
      console.error("no key provided");
      process.exitCode = 1;
      return;
    }
    await writeApiKey(provider, key);
    console.log(`${provider} key stored in ~/.uiprobe/credentials.json (chmod 600)`);
    return;
  }

  usage();
  process.exitCode = 1;
}

function envVarNameFor(provider: string): string {
  if (provider === "anthropic") return "ANTHROPIC_API_KEY";
  if (provider === "openai") return "OPENAI_API_KEY";
  return `${provider.toUpperCase()}_API_KEY`;
}
