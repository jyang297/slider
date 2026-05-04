import { stdin } from "node:process";
import { loadProjectConfig } from "../config/project.js";
import {
  envVarNameFor,
  listConfiguredProviders,
  resolveApiKey,
  resolveModelSelection,
  userConfigDir,
  writeApiKey,
  writeDefaultModel,
} from "../config/store.js";
import { supportedVlmProviders } from "../probes/vlm/registry.js";

function usage(): void {
  console.error("Usage:");
  console.error("  uiprobe config doctor");
  console.error("  uiprobe config set-model <provider>:<model-id>");
  console.error("  uiprobe config set-key <provider>   # reads key from stdin");
  console.error(`  supported VLM providers: ${supportedVlmProviders().join(", ")}`);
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
    const project = await loadProjectConfig(process.cwd());
    const model = await resolveModelSelection(null);
    console.log(`config dir: ${userConfigDir()}`);
    console.log(`active model: ${model.provider}:${model.model} (source: ${model.source})`);
    if (project.configPath) {
      console.log(`project config: ${project.configPath}`);
    } else {
      console.log(`project config: (none — using built-in defaults)`);
    }
    if (project.dotenv.loadedFiles.length > 0) {
      console.log(
        `dotenv: loaded ${project.dotenv.entriesLoaded} entries from ${project.dotenv.loadedFiles.join(", ")}`,
      );
    }
    console.log("");
    console.log("configured keys:");
    const configured = await listConfiguredProviders();
    if (configured.length === 0) {
      console.log("  (none)");
    } else {
      for (const entry of configured) {
        const key = await resolveApiKey(entry.provider);
        const len = key?.key.length ?? 0;
        console.log(`  ${entry.provider.padEnd(12)} length=${len}, source=${entry.source}`);
      }
    }
    console.log("");
    const supported = supportedVlmProviders();
    console.log(`supported VLM providers: ${supported.join(", ")}`);
    const missing = supported.filter((provider) => !configured.find((entry) => entry.provider === provider));
    if (missing.length > 0) {
      console.log("");
      console.log("to add a key, set the env var or run:");
      for (const provider of missing) {
        console.log(`  ${envVarNameFor(provider).padEnd(24)} or  uiprobe config set-key ${provider}`);
      }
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
