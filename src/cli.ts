#!/usr/bin/env node

import { askCommand } from "./commands/ask.js";
import { configCommand } from "./commands/config.js";
import { costCommand } from "./commands/cost.js";
import { deckCommand } from "./commands/deck.js";
import { initCommand } from "./commands/init.js";
import { judgeCommand } from "./commands/judge.js";
import { reviewCommand } from "./commands/review.js";
import { uiCommand } from "./commands/ui.js";
import { useCommand } from "./commands/use.js";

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
  if (command === "deck") {
    await deckCommand(args);
    return;
  }
  if (command === "use") {
    await useCommand(args);
    return;
  }
  if (command === "ask") {
    await askCommand(args);
    return;
  }
  if (command === "init") {
    await initCommand(args);
    return;
  }
  if (command === "judge") {
    await judgeCommand(args);
    return;
  }
  if (command === "cost") {
    await costCommand(args);
    return;
  }

  console.error("Usage:");
  console.error("  uiprobe init [--id <slug>] [--target <url>] [--source <dir>] [--yes] [--force]");
  console.error("    Scaffold uiprobe.config.json + recipes/<id>/ + decks/<id>/ for a new project.");
  console.error("  uiprobe review [<deck-id>] [--deck <id>] [--recipe <id>] [--journey <name>] [--focus a,b,c] [--target <url|path>]");
  console.error("                 [--session-focus <note>] [--change-summary <note>] [--since <git-ref>] [--model <provider>:<id>] [--output <dir>]");
  console.error("                 [--headed] [--interactive] [--mobile] [--files a.tsx,b.tsx] [--surface <name>]");
  console.error("                 (default: desktop only; pass --mobile to also run the mobile viewport)");
  console.error("    Bare 'uiprobe review <deck-id>' infers --recipe (deck name) / --journey (single) / --focus (recipe checks) / --target (recipe.targets[0]).");
  console.error("    --files / --surface narrow the run to checks whose tracked surfaces overlap (use after editing one component).");
  console.error("  uiprobe ui [--port <n>]");
  console.error("    Launches the local guidance / graph UI (default port 4321). Reads uiprobe.config.json for deck/recipe defaults.");
  console.error("  uiprobe deck reset [<deck-id>] [--surfaces-only|--notes-only] [--slide <slide-id>]");
  console.error("    Wipe accumulated guidance for a fresh interactive test.");
  console.error("  uiprobe use <deck-id> [--recipe <id>]");
  console.error("    Switch the project's default deck (writes uiprobe.config.json).");
  console.error("  uiprobe ask \"<query>\" [--save <slug>] [--dry-run] [--print] [--headed] [--model <provider>:<id>]");
  console.error("  uiprobe ask --scenario <slug>           # re-run a saved plan after editing");
  console.error("  uiprobe ask --plan-file <path>          # run a plan from a path");
  console.error("  uiprobe ask --list                       # list saved scenarios");
  console.error("    Generate or run a one-shot scenario test (e.g., \"can a 1300x5000 image upload?\").");
  console.error("    Saved plans live at decks/<id>/scenarios/<slug>.json — hand-editable.");
  console.error("  uiprobe judge \"<question>\" [--model <provider>:<id>] [--run <run-dir>]");
  console.error("    One-shot VLM call against the latest run's screenshots + your deck guidance.");
  console.error("    Use to manually verify the model is reading your guidance.");
  console.error("  uiprobe cost [--since today|week|month|<ISO-date>] [--by model|cmd|day]");
  console.error("    Per-call token + cost summary (private to you; never goes through agent stdout).");
  console.error("  uiprobe config doctor");
  console.error("  uiprobe config set-model <provider>:<model-id>");
  console.error("  uiprobe config set-key <provider>");
  process.exitCode = 1;
}

void main();
