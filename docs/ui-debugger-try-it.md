# UI Debugger Agent Try-It Guide

This document defines the simplest expected user experience for the first internal trial.

## Trial goal

A teammate should be able to run one command and inspect one run without needing to understand the whole architecture.

The first readout should come from terminal logs, not a dedicated UI.

## Trial command shape

```bash
uiprobe review \
  --target http://localhost:3000/feed \
  --journey create-post \
  --focus modal,upload,mobile \
  --deck community-platform-core \
  --session-focus "On this page, pay extra attention to the composer modal on mobile." \
  --output .uiprobe/runs/latest
```

## What the teammate should see in terminal

The command should print:

- target, journey, and focus
- resolved deck and slide
- step progression
- final findings summary
- output paths

## What the teammate should read first

The first file to read should be:

- `report.md`

This is the primary durable human-readable handoff after the terminal log.

## What the coding agent should read first

The first file to read should be:

- `report.json`

This is the canonical machine-readable handoff.

## What an agent should use when it needs raw evidence

The first file to consult should be:

- `artifacts/index.json`

This lets the agent find:

- screenshots
- DOM snapshots
- trace files
- step-level evidence

without guessing file structure.

## What should happen on a later run

If the same or a similar target is debugged later, the system should:

- load the deck again
- resolve the relevant slide
- show that deck and slide in `report.json`
- show that deck and slide in `report.md`
- use that guidance to prioritize analysis, without hiding that behavior

## Optional outputs

These outputs are optional and should not be required for Day 1 success:

- `report.html`
- lightweight deck and comment authoring UI

If present, HTML is only a derived convenience view.

Deck and comment authoring should be added later as a lightweight web UI, not as a Day 1 requirement.

## Expected run directory

```text
.uiprobe/runs/latest/
  run.json
  report.json
  report.md
  artifacts/
    index.json
    screenshots/
    dom/
    logs/
    trace/
```

## Trial success checklist

The internal trial is successful if:

- the command runs locally
- the teammate can understand the terminal output without opening raw artifacts first
- the teammate can understand `report.md`
- a coding agent can consume `report.json`
- evidence can be resolved through `artifacts/index.json`
- at least one modal, upload, or mobile issue is described as a structured finding
- a deck and slide are loaded and reflected in a later run
