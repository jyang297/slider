# UI Debugger Agent Implementation Plan

This document turns the Day 1 specification into an execution plan.

## Phase 1. Skeleton

Build:

- `uiprobe review` CLI skeleton
- review request parsing
- output directory management
- run id generation
- target identity skeleton
- deck file format
- terminal log scaffolding

Deliverable:

- one command creates a run directory and saves a placeholder `run.json`

## Phase 2. Browser runner

Build:

- Playwright session bootstrap
- desktop viewport support
- mobile emulation support
- named journey execution
- screenshot capture
- trace capture

Deliverable:

- one journey can run locally and produce deterministic artifacts

## Phase 3. Deck layer

Build:

- deck model
- slide model
- speaker notes model
- simple file-backed storage
- slide matching
- active deck metadata in run context

Deliverable:

- the debugger can load deck guidance for a target and use it in the run

## Phase 4. Evidence model

Build:

- step model
- modal stack capture
- bbox capture for key elements
- console and network summary
- DOM snapshot persistence

Deliverable:

- a stable evidence bundle contract

## Phase 5. Probe layer

Build:

- modal probe
- upload probe
- mobile probe
- simple signal-gap summary

Deliverable:

- structured probe result files

## Phase 6. Report layer

Build:

- aggregated JSON report
- Markdown handoff report
- evidence index
- optional minimal HTML report
- evidence references
- active deck summary
- terminal summary rendering

Deliverable:

- teammates and coding agents can inspect findings without reading raw artifacts

## Phase 7. Agent handoff

Build:

- concise terminal summary
- stable stdout shape for human scanning
- stable report paths

Deliverable:

- Codex, Claude Code, or another tool can consume the result cleanly
- a teammate can stay in the terminal for the first-pass readout

## Suggested first file layout

```text
src/ui_probe/
  cli/
  journeys/
  runner/
  bundle/
  probes/
  report/
```

This should stay separate from the existing `skill_manager` package until the team decides whether the UI debugger is:

- a new package inside the same repo
- a product surface inside the current package
- or a separate repo later

## Day 1 engineering principle

Prefer a narrow, deterministic path over a clever, flexible one.

The first version should be easy to run, easy to inspect, and easy to extend.

Day 1 should optimize for:

- direct coding-agent consumption
- easy human review
- deterministic artifact structure
- target continuity across repeated debugging runs
- no dependency on a dedicated authoring UI

It should not optimize first for polished visual presentation.

## Deferred phase

After the CLI and artifact loop is stable, add a lightweight web UI for:

- deck browsing
- slide editing
- comment and guidance authoring

That UI should remain outside the critical execution path of `uiprobe review`.
