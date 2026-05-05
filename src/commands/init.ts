import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";

import { scanSourceForSurfaces } from "../recipes/scanner.js";

interface Detected {
  framework: string | null;
  sourceRoot: string;
  packageId: string;
  packageName: string;
}

async function readPackageJson(cwd: string): Promise<{ name?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> } | null> {
  const filePath = path.join(cwd, "package.json");
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(await readFile(filePath, "utf-8"));
  } catch {
    return null;
  }
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/^@[^/]+\//, "") // drop npm scope
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "slider-app"
  );
}

async function detect(cwd: string): Promise<Detected> {
  const pkg = await readPackageJson(cwd);
  const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) };

  let framework: string | null = null;
  if (deps.next) framework = "next.js";
  else if (deps["@remix-run/react"]) framework = "remix";
  else if (deps.astro) framework = "astro";
  else if (deps.vite || deps["@vitejs/plugin-react"]) framework = "vite";
  else if (deps["@sveltejs/kit"]) framework = "sveltekit";
  else if (deps.react) framework = "react";
  else if (deps.vue) framework = "vue";

  const candidates = ["app", "src", "pages", "components"];
  let sourceRoot = "app";
  for (const c of candidates) {
    if (existsSync(path.join(cwd, c))) {
      sourceRoot = c;
      break;
    }
  }

  const packageName = pkg?.name ?? path.basename(cwd);
  const packageId = slugify(packageName);

  return { framework, sourceRoot, packageId, packageName };
}

async function ask(rl: ReturnType<typeof createInterface>, prompt: string, def: string): Promise<string> {
  const display = def ? `${prompt} [${def}]: ` : `${prompt}: `;
  const answer = (await rl.question(display)).trim();
  return answer || def;
}

async function askYesNo(rl: ReturnType<typeof createInterface>, prompt: string, def: boolean): Promise<boolean> {
  const display = `${prompt} [${def ? "Y/n" : "y/N"}]: `;
  const answer = (await rl.question(display)).trim().toLowerCase();
  if (!answer) return def;
  return answer === "y" || answer === "yes";
}

interface Templates {
  config: string;
  recipe: string;
  deck: string;
  slides: string;
}

function buildTemplates(args: {
  id: string;
  name: string;
  target: string;
  sourceRoot: string;
  includeStarterJourney: boolean;
}): Templates {
  const { id, name, target, sourceRoot, includeStarterJourney } = args;

  const config = {
    deck: id,
    recipe: id,
    decks_root: "decks",
    recipes_root: "recipes",
    source_root: sourceRoot,
  };

  const recipe = {
    recipe_id: id,
    recipe_version: "1" as const,
    targets: [target],
    source: { scan: [sourceRoot] },
    selectors: {},
    signals: {},
    tracked_modals: [],
    tracked_bboxes: [],
    journeys: {
      default: {
        steps: includeStarterJourney
          ? [
              { kind: "snapshot", label: "baseline", action: "navigate" },
              { kind: "wait", ms: 200 },
              { kind: "snapshot", label: "settled", action: "post-load" },
            ]
          : [{ kind: "snapshot", label: "baseline", action: "navigate" }],
      },
    },
    checks: [],
  };

  const deck = {
    deck_id: id,
    name,
    app_id: id,
    goal: "",
    global_guidance: [],
    style_rules: [],
    interaction_principles: [],
  };

  const slides = [
    {
      slide_id: "main",
      deck_id: id,
      surface_type: "page",
      route_pattern: "/",
      surface_id: "main",
      title: `${name} · main`,
      expected_outcome: "",
      journey_refs: ["default"],
      target_elements: [],
      speaker_notes: [],
      special_checks: [],
      recent_changes: [],
      known_risks: [],
    },
  ];

  const stringify = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

  return {
    config: stringify(config),
    recipe: stringify(recipe),
    deck: stringify(deck),
    slides: stringify(slides),
  };
}

async function writeFileSafe(filePath: string, contents: string, force: boolean): Promise<"written" | "skipped"> {
  if (existsSync(filePath) && !force) {
    return "skipped";
  }
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, contents, "utf-8");
  return "written";
}

function starterScenarios(args: { id: string; discoveredSurfaces: string[] }): Array<{ name: string; contents: string }> {
  const { id, discoveredSurfaces } = args;
  const bboxAssertions = discoveredSurfaces.slice(0, 6).map((surface) =>
    [
      `  - kind: bbox_within_viewport`,
      `    uiprobe: ${surface}`,
      `    description: ${surface} bbox fits inside the viewport (no clipping or off-screen overflow)`,
    ].join("\n"),
  );
  const layoutAssertionsBlock =
    bboxAssertions.length > 0
      ? bboxAssertions.join("\n")
      : `  # Add bbox_within_viewport assertions per tagged element you want to keep on-screen.\n  # Example:\n  # - kind: bbox_within_viewport\n  #   uiprobe: hero-heading`;

  return [
    {
      name: "home-loads-clean.md",
      contents: [
        "---",
        "scenario_id: home-loads-clean",
        'scenario_version: "1"',
        'query: "the home page loads without console errors or hydration warnings"',
        'description: "Generic safety canary: navigate, settle, assert no errors in the console."',
        "expectations:",
        "  - The home page renders without throwing",
        "  - No React hydration mismatch warnings",
        "  - No uncaught console.error",
        "steps:",
        "  - kind: snapshot",
        "    label: home-loaded",
        "  - kind: wait",
        "    ms: 600",
        "  - kind: snapshot",
        "    label: home-settled",
        "assertions:",
        '  - kind: console_excludes',
        '    pattern: "[error]"',
        "    description: no console.error during load",
        '  - kind: console_excludes',
        '    pattern: "Hydration"',
        "    description: no React hydration warnings",
        '  - kind: console_excludes',
        '    pattern: "Warning:"',
        "    description: no React render-phase warnings",
        "---",
        "",
        "# home-loads-clean",
        "",
        "> Auto-written by `slider init`. A generic canary every project benefits from.",
        "",
        "## Notes",
        "",
        "If your home page intentionally logs warnings during load (e.g. a feature-flag",
        "diagnostic), narrow the `console_excludes` patterns. Otherwise leave as-is.",
        "",
        "Re-run anytime with: `slider ask --scenario home-loads-clean`.",
        "",
      ].join("\n"),
    },
    {
      name: "no-element-overflows-viewport.md",
      contents: [
        "---",
        "scenario_id: no-element-overflows-viewport",
        'scenario_version: "1"',
        'query: "every uiprobe-tagged element is fully visible inside the viewport"',
        'description: "Layout-regression canary. Fails if any tracked element gets pushed off-screen by transforms, fixed widths, or breakpoint bugs."',
        "expectations:",
        "  - Every tracked element has a bbox fully within the current viewport",
        "  - No element is clipped at top/bottom/left/right",
        "steps:",
        "  - kind: snapshot",
        "    label: baseline",
        "assertions:",
        layoutAssertionsBlock,
        "---",
        "",
        "# no-element-overflows-viewport",
        "",
        "> Auto-written by `slider init`. Each tagged element gets a bbox check.",
        "",
        "## Notes",
        "",
        `As you add new \`data-uiprobe="..."\` attributes to ${id}, append matching`,
        "`bbox_within_viewport` assertions here so they're covered automatically:",
        "",
        "```yaml",
        "- kind: bbox_within_viewport",
        "  uiprobe: my-new-thing",
        "```",
        "",
        "This scenario is what catches the 'fixed-width with translate(-110px) pushes",
        "the heading off the left edge on mobile' class of regression — `selector_visible`",
        "alone misses it because Playwright considers the element visible even when",
        "transformed off-screen.",
        "",
      ].join("\n"),
    },
  ];
}

export const AGENT_SKILL_BODY = `# slider — UI debugger

Read-only browser tester. You edit code; slider tells you what's broken.

## When to use slider

- User reports a UI bug, layout glitch, mobile-only issue, or broken interaction
- User asks "does X still work" / "verify Y" — anything that needs a real browser
- After UI edits, before claiming the task is done

## Before you edit any UI: read the deck

The user's expectations live in \`decks/<deck-id>/slides.json\`. Each slide is one
interface (page / modal / panel). Before editing a UI component, find the slide
whose \`route_pattern\` (or \`surface_id\`, for modals) matches what you're about
to touch, and read its \`speaker_notes\` and \`special_checks\`. Those entries are
the user's stated rules — color preferences, layout invariants, "don't break X".

Also check \`decks/<deck-id>/deck.json\` for \`global_guidance\` (rules that apply
across the whole app).

If the user just told you "make the home page colorful", and \`slides.json\` for
the home slide already says "landing page should be colorful", you're not
discovering a new requirement — you're executing an existing one. After the
edit, \`slider review\` will judge your output against that same note.

## Three commands

\`\`\`sh
slider review                                         # run the configured deck
slider ask "verify Escape closes the composer modal"  # ad-hoc plan, generated + run
slider judge "is the hero heading aligned correctly?" # vision check on latest screenshots
\`\`\`

Output: \`.slider/runs/latest/report.md\` (humans) + \`report.json\` (you).
Screenshots: \`.slider/runs/latest/artifacts/screenshots/*.png\`.

## After you edit: capture new intent

If a finding surfaces something the user cares about that wasn't in the deck
yet (e.g., they said "the submit button should always stay visible"), write
that as a one-line note in the relevant slide's \`speaker_notes\` so the next
\`slider review\` enforces it. The deck is the project's growing contract.

## Read-only contract

slider NEVER edits source. After running, read \`report.md\`, then make code edits yourself based on findings.

## Stuck?

- \`slider config doctor\` — verify API keys + model are set
- \`slider ui\` — web dashboard at http://localhost:4321
`;

const CLAUDE_SKILL = `---
name: slider
description: UI debugger — read-only browser tester. Use when the user reports a UI bug, layout glitch, mobile-only issue, or asks to verify a flow in a real browser.
---

${AGENT_SKILL_BODY}`;

function takeFlag(args: string[], name: string): string | null {
  const idx = args.indexOf(name);
  return idx !== -1 && idx < args.length - 1 ? args[idx + 1] : null;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

function normalizeSourceRoot(input: string): string {
  // Trim, drop leading "./", strip trailing slashes. Empty / "." -> ".".
  const trimmed = input.trim().replace(/^\.\//, "").replace(/\/+$/, "");
  return trimmed === "" ? "." : trimmed;
}

function normalizeTarget(input: string): string {
  const trimmed = input.trim();
  if (/^https?:\/\//.test(trimmed) || trimmed.startsWith("file://")) return trimmed;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/.test(trimmed) || /^[a-z0-9.-]+:\d+(\/.*)?$/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return trimmed;
}

function usage(): void {
  console.error("Usage: slider init [options]");
  console.error("");
  console.error("Interactive scaffold for a slider-instrumented project. Creates:");
  console.error("  slider.config.json  recipes/<id>/recipe.json  decks/<id>/{deck,slides}.json");
  console.error("");
  console.error("Options:");
  console.error("  --id <slug>          project id (default: derived from package.json name)");
  console.error("  --target <url>       app URL (default: http://localhost:3000)");
  console.error("  --source <dir>       source root to scan (default: auto-detect app/src/pages)");
  console.error("  --yes                accept all defaults non-interactively");
  console.error("  --force              overwrite existing files");
}

export async function initCommand(args: string[]): Promise<void> {
  if (hasFlag(args, "--help") || hasFlag(args, "-h")) {
    usage();
    return;
  }

  const cwd = process.cwd();
  const detected = await detect(cwd);
  const yes = hasFlag(args, "--yes");
  const force = hasFlag(args, "--force");

  const cliId = takeFlag(args, "--id");
  const cliTarget = takeFlag(args, "--target");
  const cliSource = takeFlag(args, "--source");

  console.log("slider init — scaffold a starter config");
  console.log("");
  console.log("detected:");
  console.log(`  framework:   ${detected.framework ?? "(unknown)"}`);
  console.log(`  source root: ${detected.sourceRoot}`);
  console.log(`  project id:  ${detected.packageId}  (from ${detected.packageName})`);
  console.log("");

  let id = cliId ?? detected.packageId;
  let target = normalizeTarget(cliTarget ?? "http://localhost:3000");
  let sourceRoot = normalizeSourceRoot(cliSource ?? detected.sourceRoot);
  let starterJourney = true;

  if (!yes && stdin.isTTY) {
    const rl = createInterface({ input: stdin, output: stdout });
    try {
      id = slugify(await ask(rl, "Project id", id));
      target = normalizeTarget(await ask(rl, "Target URL", target));
      sourceRoot = normalizeSourceRoot(await ask(rl, "Source root to scan", sourceRoot));
      starterJourney = await askYesNo(
        rl,
        "Include a starter journey (navigate + wait + snapshot)?",
        true,
      );
    } finally {
      rl.close();
    }
    console.log("");
  } else if (!yes) {
    console.log("(non-tty stdin — using defaults; pass --yes to silence this notice or run interactively)");
  }

  // Quick scan so the user sees what's already taggable
  let discoveredSurfaceNames: string[] = [];
  if (existsSync(path.join(cwd, sourceRoot))) {
    const found = await scanSourceForSurfaces([path.resolve(cwd, sourceRoot)]);
    discoveredSurfaceNames = found.map((entry) => entry.name);
    if (found.length === 0) {
      console.log(`scanner: no data-uiprobe="..." attributes in ${sourceRoot}/ yet — see next steps below`);
    } else {
      const preview = found.slice(0, 8).map((f) => f.name).join(", ");
      console.log(`scanner: found ${found.length} surface${found.length === 1 ? "" : "s"} in ${sourceRoot}/  (${preview}${found.length > 8 ? ", …" : ""})`);
    }
    console.log("");
  }

  const templates = buildTemplates({
    id,
    name: detected.packageName,
    target,
    sourceRoot,
    includeStarterJourney: starterJourney,
  });

  const starters = starterScenarios({ id, discoveredSurfaces: discoveredSurfaceNames });

  const targets = [
    { rel: "slider.config.json", contents: templates.config },
    { rel: path.join("recipes", id, "recipe.json"), contents: templates.recipe },
    { rel: path.join("decks", id, "deck.json"), contents: templates.deck },
    { rel: path.join("decks", id, "slides.json"), contents: templates.slides },
    ...starters.map((entry) => ({
      rel: path.join("decks", id, "scenarios", entry.name),
      contents: entry.contents,
    })),
    { rel: path.join(".claude", "skills", "slider", "SKILL.md"), contents: CLAUDE_SKILL },
    { rel: "AGENTS.md", contents: AGENT_SKILL_BODY },
  ];

  let wrote = 0;
  let skipped = 0;
  for (const target of targets) {
    const result = await writeFileSafe(path.join(cwd, target.rel), target.contents, force);
    if (result === "written") {
      wrote += 1;
      console.log(`  [write]   ${target.rel}`);
    } else {
      skipped += 1;
      console.log(`  [skip]    ${target.rel}  (exists; pass --force to overwrite)`);
    }
  }

  console.log("");
  if (wrote === 0) {
    console.log("Nothing was written. Re-run with --force to overwrite, or delete the existing files first.");
    process.exitCode = 1;
    return;
  }

  console.log("Next steps:");
  console.log(`  1. Tag interactive elements with data-uiprobe="<name>" in ${sourceRoot}/`);
  console.log("     e.g.  <button data-uiprobe=\"composer-trigger\">Open</button>");
  console.log(`  2. Start your dev server so ${target} responds`);
  console.log("  3. slider ask --scenario home-loads-clean      # canary: no console errors");
  console.log("  4. slider ask --scenario no-element-overflows-viewport  # layout regression");
  console.log("  5. slider ask \"<question>\"                    # ad-hoc one-shot");
  console.log("");
  console.log("Optional:");
  console.log("  slider ui                     # web dashboard at http://localhost:4321");
  console.log("  slider config doctor          # verify keys / model are wired");
  console.log("  slider cost                   # per-call cost summary (you only)");
  console.log("");
  console.log("Agent integration (Claude Code, Codex, Cursor, …):");
  console.log("  .claude/skills/slider/SKILL.md   # Claude Code picks this up — invoke as /slider");
  console.log("  AGENTS.md                        # Codex / Cursor / generic agents read this");
  console.log("  Edit either file to customize what your coding agent reads about slider.");
}
