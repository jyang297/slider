#!/usr/bin/env node

import { configCommand } from "./commands/config.js";
import { reviewCommand } from "./commands/review.js";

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

  console.error("Usage:");
  console.error("  uiprobe review --target <url> --journey <name> --focus modal,upload,mobile --deck <deck-id> [--recipe <id>] [--session-focus <note>] [--change-summary <note>] [--since <git-ref>] [--model <provider>:<id>] [--output <dir>]");
  console.error("  uiprobe config doctor");
  console.error("  uiprobe config set-model <provider>:<model-id>");
  console.error("  uiprobe config set-key <provider>");
  process.exitCode = 1;
}

void main();
