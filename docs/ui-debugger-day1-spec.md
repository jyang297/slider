# UI Debugger Agent Day 1 Spec

This document defines the first version narrowly enough that implementation can start immediately.

## Goal

Allow a teammate to run one UI debugging command against a local or preview environment and receive a useful report for a bounded community-platform journey.

## Day 1 user story

A teammate runs a command against a target page, selects one predefined journey, and receives:

- a replayable artifact bundle
- a machine-readable JSON report
- a text handoff report that both humans and non-multimodal coding agents can read
- terminal logs that show progress, resolved deck context, and final findings

The first version should be useful for:

- modal debugging
- upload flow debugging
- mobile layout debugging
- repeated debugging with deck-loaded interface guidance

## Non-goals

Day 1 should not include:

- a native Mac app
- a native Windows app
- a general crawler
- automatic code fixing
- autonomous browsing by multiple probes
- real-device iOS or Android automation as a hard dependency
- automatic long-form conversational memory extraction
- a full deck/comment authoring UI

## Day 1 entrypoint

The only required entrypoint is:

```bash
uiprobe review
```

Example:

```bash
uiprobe review \
  --target http://localhost:3000/feed \
  --journey create-post \
  --focus modal,upload,mobile \
  --output .uiprobe/runs/latest
```

The command must do two things well:

- print readable progress and findings in the terminal
- write stable artifacts that another agent can consume programmatically

## Day 1 supported journeys

The first implementation should support only named journeys:

- `create-post`
- `reply-comment`
- `upload-media`

These journeys should be explicit code paths, not generated automatically.

## Day 1 probes

The first implementation should support exactly these probes:

- `modal`
- `upload`
- `mobile`
- `visual` may be included as a narrow rules-based check when the page is a controlled local test surface

The system may also compute a small `signal-gap` summary, but it should not be treated as a separate heavy probe in Day 1.

## Day 1 deck behavior

The first implementation should support:

- loading one explicit deck
- resolving one relevant slide for the current target
- applying per-slide speaker notes
- applying optional session focus for the current run

The first implementation should not require:

- embeddings
- semantic retrieval
- automatic slide generation from every run

## Day 1 evidence bundle

Each run must produce a bundle containing:

- run metadata
- journey metadata
- full-page screenshots
- current viewport screenshots
- step screenshots
- DOM snapshot per important step
- console log summary
- network summary
- current URL per step
- viewport metadata
- trace path or trace archive reference
- important element bounding boxes
- modal stack snapshot
- active deck and slide summary

## Day 1 outputs

Each run must produce:

- `report.json`
- `report.md`
- `artifacts/index.json`
- `artifacts/` directory

Each run should also print a terminal summary including:

- target
- journey
- deck and slide resolution
- step-by-step progress
- final finding titles and severity
- output paths

Optional:

- `report.html`
- lightweight web UI for deck/comment authoring in a later phase

## Day 1 success criteria

The first version is successful if a teammate can:

- run one command locally
- watch useful progress in the terminal without opening artifacts first
- debug at least one community-platform journey
- see findings tied to specific regions or steps
- feed the output directly into a coding agent that does not require image input
- understand what signal is missing when the system is uncertain
- see which deck guidance and slide notes were active for the current target
