#!/usr/bin/env node

import { configCommand } from "./commands/config.js";
import { reviewCommand } from "./commands/review.js";
import { uiCommand } from "./commands/ui.js";

async function main(): Promise<void> {
  const [, , command, ...args] = process.argv;

  if (command === "review") {
    await reviewCommand(args);
    return;
  }
  if (command === "config") {
    await configCommand(args);
    return;
  }
  if (command === "ui") {
    await uiCommand(args);
    return;
  }

  console.error("Usage:");
  console.error("  uiprobe review [<deck-id>] [--deck <id>] [--recipe <id>] [--journey <name>] [--focus a,b,c] [--target <url|path>]");
  console.error("                 [--session-focus <note>] [--change-summary <note>] [--since <git-ref>] [--model <provider>:<id>] [--output <dir>]");
  console.error("    Bare 'uiprobe review <deck-id>' infers --recipe (deck name) / --journey (single) / --focus (recipe checks) / --target (recipe.targets[0]).");
  console.error("  uiprobe ui [--port <n>]");
  console.error("    Launches the local guidance / graph UI (default port 4321). Reads uiprobe.config.json for deck/recipe defaults.");
  console.error("  uiprobe config doctor");
  console.error("  uiprobe config set-model <provider>:<model-id>");
  console.error("  uiprobe config set-key <provider>");
  process.exitCode = 1;
}

void main();
