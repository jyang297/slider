# UI Debugger Lab — Next.js

Next.js App Router parallel of `../test-site/`. Same intentional defects (heading misalignment,
broken modal trigger, upload-state desync, mobile bar leakage) plus one Next.js-specific bug:
a hydration mismatch in `LiveStatus`.

See [`PROBLEMS.md`](./PROBLEMS.md) for the full defect list and which selectors to probe.

## Run

```sh
cd test-site-nextjs
npm install
npm run dev          # serves http://localhost:3001
```

## Probe it

From the repo root:

```sh
npx uiprobe review ui-debugger-lab \
  --target http://localhost:3001 \
  --output .uiprobe/runs/test-nextjs
```

This reuses the existing `ui-debugger-lab` recipe — the `data-uiprobe` selectors are identical
between the static lab and this Next.js version, so the modal / broken-trigger / upload / mobile /
visual probes all apply unchanged.

The hydration-mismatch defect (#5 in `PROBLEMS.md`) isn't covered by any current check; it would
need a new recipe check that inspects `step.console_events`.

## Coding agents

See [`AGENTS.md`](./AGENTS.md) for the rules a coding agent (Claude Code, Cursor, etc.) should
follow in this project. TL;DR: after editing UI files, run `npx uiprobe review` before completing
the task. The included `.claude/settings.json` hook will remind any Claude Code session.

## Source-as-truth surfaces

The recipe (`recipes/uiprobe-nextjs-lab/recipe.json`) declares `source.scan: ["test-site-nextjs/app"]`.
On each run, ui-probe scans those files for `data-uiprobe="..."` attributes and auto-derives
selectors + tracked bboxes. Adding a new tagged element only requires adding the attribute — the
recipe doesn't need to be edited unless you're adding a new *behavior check* (a new journey or
a new check in the recipe file).

