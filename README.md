# slider

A UI debugger for web apps that runs a controlled browser, captures evidence, and
emits findings — for humans _and_ coding agents to read. You author a small JSON
playbook (a _recipe_) describing what to look for; slider drives the browser, runs
checks, and produces a structured report.

slider is **read-only on your source code**. It observes and reports. The calling
agent (or you) own all code edits.

---

## Mental model — the four words you'll see everywhere

It helps to keep these straight:

| Term        | What it is                                                                                                                                                                | Where it lives                                                                                             | Who edits it                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Recipe**  | The technical playbook: target URL, selectors, signals, journey steps, checks. The shape of the run.                                                                      | `recipes/<id>/recipe.json`                                                                                 | You / the agent (when adding new checks)                                         |
| **Deck**    | A folder of human guidance for a recipe: deck-wide rules, plus per-page notes. The agent reads these to give findings context.                                            | `decks/<id>/deck.json` + `slides.json`                                                                     | Mostly you (the human); the agent appends to slide notes during interactive runs |
| **Slide**   | One specific UI surface inside a deck — a page, a modal, a panel. Each has its own notes / expectations.                                                                  | `decks/<id>/slides.json` (one entry per slide)                                                             | You (via Notes tab) or the agent (interactive mode)                              |
| **Surface** | A named element the recipe tracks: a tracked modal, a tracked bbox, or a focus area like "upload". Surfaces show up in findings, in the graph, in the annotation gallery. | Derived from `recipe.tracked_modals`, `tracked_bboxes`, and `data-uiprobe="..."` attributes in your source | The recipe author + the source scanner (auto)                                    |

Plus a few smaller terms:

- **Journey** — a sequence of steps the recipe runs (click, upload, wait, snapshot).
- **Step** — one action plus a captured snapshot at known points.
- **Snapshot** — a captured moment: screenshot + DOM + observed signals + element bboxes.
- **Signal** — a boolean computed from the live page (`modal_visible`, `submit_button_enabled`, `hero_heading_misaligned`).
- **Check** — a hypothesis the recipe wants verified (e.g. _"submit shouldn't be enabled while uploading"_). A check fires if its match condition holds; firing produces a _finding_.
- **Finding** — what the user sees: severity, title, prose, screenshots, suggested fix.
- **Probe (verb)** — one execution of a recipe against a target.

The data flow:

```
   slider.config.json  →  recipe.json (target URL)  →  Playwright drives browser
                            ↓
                          journey runs, snapshots captured
                            ↓
                          checks evaluated against snapshots
                            ↓
                          findings → report.md, report.json, artifacts/
```

---

## Install

**One-time setup** (slider itself, in this repo):

```sh
npm install
npx playwright install chromium
npm run build
cd web && npm install && npm run build && cd ..
npm link             # makes `slider` available globally on your machine
```

After `npm link`, `slider --help` works from any directory. Your target projects don't need slider as a dependency — they just need `slider.config.json` + `recipes/` + `decks/` (which `slider init` creates for them).

**Future distribution path:** `npm publish` (under a chosen package name) so consumers can `npm install -g <name>` instead of cloning + linking. The `package.json` `files` field is already set; the `prepublishOnly` script auto-builds the web bundle. Nothing else is required to publish.

---

## Configure

Create `slider.config.json` at your project root (or run `slider use <deck-id>` to do it):

```jsonc
{
  "deck": "my-deck",
  "recipe": "my-deck",
  "decks_root": "decks",
  "recipes_root": "recipes",
  "source_root": "app",
}
```

API keys go in `.env` (gitignored) at the same dir:

```
ANTHROPIC_API_KEY=sk-ant-...
# or
OPENAI_API_KEY=sk-proj-...
# or
OPENROUTER_API_KEY=sk-or-v1-...
```

Verify with `slider config doctor` — it should print which keys it found.

---

## Run

Two front doors:

### CLI (fast, agent-friendly)

```sh
slider review                # uses the deck/recipe from config
slider review my-deck         # positional override
slider review --interactive   # headed Chromium + in-page overlay prompts
slider review --files app/components/Modal.tsx   # scope to one component
```

Outputs land in `.slider/runs/latest/`:

- `report.md` — humans read this
- `report.json` — agents read this
- `artifacts/screenshots/*.png`, `artifacts/dom/*.html`, `artifacts/probes/<check>/call.json`

### Web UI (post-run review for humans)

```sh
slider ui                     # serves http://localhost:4321
```

One page, no tabs. Findings as cards grouped under `Fix first / Triage / Optional`. Each card has the screenshot, the model's prose, and an inline "Add note" editor that writes guidance back into `slides.json`. Run probe button at the top streams logs + reloads when done.

---

## Adopting slider in your project

Two commands to first useful run:

### 1. Tag your DOM

Add `data-uiprobe="some-name"` to elements slider should know about. Stable, kebab-case names — describe what the element _is_, not what it does (`hero-heading`, not `main-h1`).

```tsx
<button data-uiprobe="composer-trigger" onClick={open}>Open composer</button>
<div data-uiprobe="composer-modal" role="dialog">…</div>
<input data-uiprobe="file-input" type="file" />
```

The source scanner picks these up automatically — you don't have to maintain a list anywhere.

### 2. `slider init`

```sh
cd your-project
slider init
```

A 30-second wizard that:

- detects your framework (Next.js / Remix / Vite / etc.) from `package.json`
- detects your source root (`app/` → `src/` → `pages/`)
- slugifies the project id
- scans your source so you can see how many `data-uiprobe` surfaces are already there
- writes `slider.config.json`, `recipes/<id>/recipe.json`, `decks/<id>/deck.json`, `decks/<id>/slides.json`
- writes `.claude/skills/slider/SKILL.md` and `AGENTS.md` so your coding agent picks slider up automatically (see [Use from your coding agent](#use-from-your-coding-agent) below)

The generated recipe is intentionally **minimal**: one `default` journey that just navigates and snapshots, zero checks. That's enough to run.

```sh
slider review                # navigates to your dev server, captures a screenshot
```

You're done. Findings can be added later when you have repeatable checks worth enforcing — see [Two ways to test](#two-ways-to-test) below.

Flags:

```sh
slider init --yes                    # accept all defaults non-interactively
slider init --target http://app.test --source web --id my-app
slider init --force                  # overwrite existing files
```

---

## Use from your coding agent

`slider init` drops two skill files at your project root so coding agents
notice slider and use it on UI tasks:

| File | Audience | How it's picked up |
| --- | --- | --- |
| `.claude/skills/slider/SKILL.md` | Claude Code | Auto-discovered. Invoke as `/slider`, or Claude reads it whenever the current task matches the skill description. |
| `AGENTS.md` | Codex, Cursor, Aider, generic agents | Auto-loaded into the agent's context on session start. |

Both files contain the same compact instruction set: *when* to reach for slider
(UI bug, layout glitch, "verify this flow"), *which* commands to run (`slider
review` / `ask` / `judge`), *where* output lands (`.slider/runs/latest/`), and
the read-only contract (slider observes; the agent edits code).

The skill also tells the agent to **read the deck before editing UI**. Slide
notes in `decks/<id>/slides.json` capture the user's stated expectations (e.g.
*"landing page should be colorful"*) and slider's VLM judges screenshots
against those same notes after every run — so when you write a slide note, the
human, the agent, and the model all share one source of truth.

**Customize them** — edit either file directly. They're plain markdown. Keep
the tone short; everything in these files goes into your agent's context window
on every relevant task. If you already had an `AGENTS.md`, slider skips it and
prints `[skip] AGENTS.md` — manually copy the snippet from
`.claude/skills/slider/SKILL.md` (drop the YAML frontmatter) into your existing
`AGENTS.md`, or re-run with `slider init --force`.

Sanity-check the integration:

```sh
# Claude Code
claude   # then type: /slider     # the skill should appear in the menu

# Codex / Cursor / others
# Open the project; the agent should now mention slider when you describe a UI bug.
```

---

## Two ways to test

slider has two distinct testing flows. Pick the one that fits the situation.

### `slider review` — formal, repeatable checks

Recipe-driven. You author `journeys` and `checks` once; every `slider review` walks the same journey and evaluates the same checks. Findings appear if a check's match condition holds.

Best for: regression testing in CI, or whenever you want a stable list of "things that should keep being true." Authoring cost: medium (you write JSON for each check). Pays off when you re-run a lot.

### `slider ask` — ad-hoc, scenario-driven

Question-driven. You write a natural-language query; the configured model generates a structured plan; slider runs it; reports pass/fail per assertion.

```sh
slider ask "verify that pressing Escape closes the composer modal"
slider ask "try uploading a 1300x5000 image — does it accept it?"
slider ask "what happens when I click submit before typing anything?"
```

The generated plan saves to `decks/<id>/scenarios/<slug>.json` — hand-editable, re-runnable:

```sh
$EDITOR decks/<id>/scenarios/<slug>.json    # tweak as needed
slider ask --scenario <slug>                # re-run, no model call
```

Best for: exploratory testing, edge cases, "I'm not sure how this should behave but let's find out." Authoring cost: zero (LLM does it). Per-run cost: a small model call.

You don't need to write any `checks` in your recipe to use `slider ask`. It works with the minimal recipe `init` produces.

---

## Modes

| Mode               | Flag                                          | What you see                                                                                                                                                                            |
| ------------------ | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Headless (default) | (none)                                        | Nothing — Playwright runs invisibly. Fast.                                                                                                                                              |
| Headed             | `--headed`                                    | Real Chromium window opens, runs the journey at full speed, closes.                                                                                                                     |
| Interactive        | `--interactive`                               | Headed + an in-page overlay pops up at each unack'd surface during the journey. You type a sentence; the journey resumes. The overlay is anchored beside the element being asked about. |
| Scoped             | `--files <a.tsx,b.tsx>` or `--surface <name>` | Run only checks whose surfaces are touched by those files / names. Useful when the agent edited one component and wants only related findings.                                          |

Combine: `slider review --interactive --files app/components/Modal.tsx`.

---

## VLM checks

Some checks require a model to judge ("does this hero region look polished or generic?"). Mark a check `requires: "vlm"` and add `vlm_prompt: "..."` in the recipe. Configure a model:

```sh
slider config set-model openai:gpt-5-mini       # or openai:gpt-4o-mini, anthropic:claude-opus-4-7, openrouter:openai/gpt-4o-mini, etc.
```

Or pass `--model openai:gpt-5-mini` per run. Supported providers: `anthropic`, `openai`, `openrouter`. The OpenRouter route gives you Gemini, DeepSeek, Llama Vision, etc. with one key.

Check whether VLM is wired:

```sh
slider review --recipe my-deck-vlm
# stdout: model: openai:gpt-5-mini (source: cli)
# (NOT "vlm: skipped — ...")
jq '{engine, in:.usage.input_tokens, out:.usage.output_tokens}' .slider/runs/latest/artifacts/probes/<vlm-check>/call.json
# engine: "vlm:openai" (not "vlm:noop")
# tokens > 0
```

---

## Read-only contract

slider writes only to:

- `<repo>/.slider/<run-id>/` — run artifacts (screenshots, reports, traces)
- `<repo>/decks/<id>/` — guidance JSON (slides.json, .known-surfaces.json)
- `~/.slider/` — your config + credentials
- `$TMPDIR/` — Playwright fixtures

It **never** writes to `app/`, `src/`, recipe files, or any other source. Code edits are the agent's job (or yours). When you run `slider review`, treat its output as input to your next code-edit decision — not as something that has already mutated the codebase.

---

## Troubleshooting

| Symptom                                                        | Cause / fix                                                                                                                                                                   |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vlm: skipped — no <provider> API key configured`              | Set the key in `.env` (e.g. `OPENAI_API_KEY=...`) or run `slider config set-key <provider>`. Confirm with `slider config doctor`.                                             |
| `vlm: skipped — provider 'X' not wired for VLM`                | Use one of `anthropic`, `openai`, `openrouter`. Other providers aren't built.                                                                                                 |
| `recipe '<id>' targets '/foo' but no matching file exists`     | The recipe's `targets[0]` is a relative path that doesn't resolve under `<rootDir>` or `<rootDir>/test-site`. Either fix the path, or pass `--target http://your.dev.server`. |
| Interactive mode flashes the browser and exits with no prompts | All surfaces are already ack'd. Run `slider deck reset <deck-id> --surfaces-only` (or click "Reset acks" in the web UI top bar).                                              |
| `npx slider` fails with `404 Not Found`                        | You're not running from the repo root, or `npm link` wasn't run. After `npm link` you can use `slider` directly from any directory.                                           |
| Web UI shows old deck after `slider use <other>`               | Should auto-refresh on next API call (config is read per request). If not, hard-refresh the browser page.                                                                     |

---

## Commands cheatsheet

```sh
# Setup (per project)
slider init                                        # wizard: writes config + recipe + deck
slider init --yes                                  # non-interactive, accept all defaults
slider init --target <url> --source <dir>          # explicit overrides
slider use <deck-id>                               # switch default deck/recipe later

# Run formal checks
slider review                                      # config defaults
slider review <deck-id>                            # one-shot deck override
slider review --interactive                        # headed + in-page prompts
slider review --files <a.tsx>                      # scope to one component
slider review --model <provider>:<model>           # one-shot model override

# Ad-hoc scenario tests (no recipe edits needed)
slider ask "<natural language query>"              # generate, save, run
slider ask "<query>" --dry-run                     # generate + save, don't run
slider ask --scenario <slug>                       # re-run a saved (possibly edited) plan
slider ask --list                                   # list saved scenarios

# Web dashboard
slider ui                                          # http://localhost:4321

# Maintenance
slider deck reset <deck-id>                        # wipe accumulated guidance
slider deck reset <deck-id> --surfaces-only        # just .known-surfaces.json
slider deck reset <deck-id> --notes-only           # just speaker_notes

# Config
slider config doctor                               # keys / model / dotenv state
slider config set-model <provider>:<model>         # persist default model
slider config set-key <provider>                   # store API key (reads stdin)

# Uninstall
slider uninstall                                   # remove project-local files (config, decks/<id>, recipes/<id>, .slider/, agent skill)
slider uninstall --user                            # also wipe ~/.slider/ (credentials, cost log, model pref)
slider uninstall --dry-run                         # preview only — touch nothing
```

`slider uninstall` is conservative by design: it only deletes paths it can prove
slider authored. If you customized `AGENTS.md` after `slider init` wrote it,
uninstall leaves it alone and tells you so. `data-uiprobe="..."` attributes you
added to your own source are never touched — uninstall prints a `grep` snippet
so you can find and remove them yourself. To remove the global `slider`
command, run `npm uninstall -g slider`.

---

## Graduating to formal checks

The minimal recipe written by `slider init` has zero `checks` — that's intentional. As you find recurring issues, you add checks to enforce them. The full anatomy of a check:

<details>
<summary>Click to expand a fully-loaded recipe with one check</summary>

```jsonc
{
  "recipe_id": "my-deck",
  "recipe_version": "1",
  "targets": ["http://localhost:3000"],
  "source": { "scan": ["app", "src"] },
  "selectors": {},
  "signals": {
    "modal_visible": { "kind": "visible", "selector": "composer_modal" }
  },
  "tracked_modals": [
    { "name": "composer-modal", "selector": "composer_modal" }
  ],
  "tracked_bboxes": [],
  "journeys": {
    "create-post": {
      "steps": [
        { "kind": "click", "selector": "composer_trigger" },
        { "kind": "wait", "ms": 200 },
        { "kind": "snapshot", "label": "modal-open", "action": "click composer trigger" }
      ]
    }
  },
  "checks": [
    {
      "id": "modal",
      "task_description": "Did the composer modal open after clicking the trigger?",
      "focus": ["modal"],
      "match": { "kind": "no_step_has_signal", "signal": "modal_visible" },
      "evidence": "all_steps",
      "severity": "high",
      "confidence": 0.92,
      "title": "Composer modal didn't open",
      "finding": "The trigger was clicked but no modal appeared.",
      "visual_observation": "No modal-visible signal in any captured snapshot.",
      "interaction_observation": "Trigger fired but state didn't change.",
      "state_observation": "Modal element absent from DOM after click.",
      "root_cause": "interaction_flow",
      "followups": [
        "Verify the click handler actually opens the modal.",
        "Add a stable visibility signal."
      ]
    }
  ]
}
```

The journey clicks the trigger; the check fires if `modal_visible` never holds across captured steps. Selectors like `composer_trigger` resolve via `recipe.selectors[key]` (explicit) or are auto-derived from `data-uiprobe="composer-trigger"` in source.

</details>

If you don't have a stable repeating regression to enforce yet — skip this. Use `slider ask` for the exploratory phase and add formal checks only when a pattern proves itself.

---

## See also

- [`AGENTS.md`](./AGENTS.md) — how a coding agent should use slider in a project
- [`docs/live-coupled-runner.md`](docs/live-coupled-runner.md) — design notes for the interactive mode

## License

MIT
