# UI Debugger Agent Architecture

This document defines the first implementation architecture with enough detail for an engineer or external AI tool to reason about the system.

## System overview

The Day 1 system has seven layers:

1. `Review request`
2. `Journey runner`
3. `Deck and slide loading`
4. `Evidence bundle`
5. `Probe execution`
6. `Aggregation and reporting`
7. `Terminal logging`

## Output philosophy

The system should be machine-readable first, human-readable second, browser-viewable third.

That means:

- `report.json` is the canonical structured output
- `report.md` is the canonical text handoff
- `artifacts/index.json` is the canonical evidence map
- terminal logs are the canonical human-facing live surface
- `report.html` is optional and derived

This rule exists because the first-class consumer is often a coding agent that may not have multimodal input support.

## 1. Review request

The input to the system is a single review request.

Minimum fields:

- `target`
- `journey`
- `focus`
- `output_dir`

Optional fields:

- `auth_profile`
- `viewport_mode`
- `base_url`
- `extra_signals`
- `notes`

## 2. Journey runner

The journey runner is the only component allowed to drive the browser.

Responsibilities:

- launch Playwright
- open the target
- execute the named journey
- capture evidence after important actions
- label each step
- save deterministic artifacts

Important design rule:

Only one browser execution path should exist per review run. Probes do not browse independently.

## 3. Deck and slide loading

Before probe execution, the system should resolve the current target and load the relevant deck context.

Responsibilities:

- load the requested deck
- resolve the best matching slide
- load slide speaker notes
- merge optional session focus
- record active deck context in the run bundle

The deck context is advisory. It must not override observed evidence.

## 4. Evidence bundle

The evidence bundle is the contract between browser execution and probe analysis.

Suggested structure:

```text
.uiprobe/runs/<run_id>/
  run.json
  report.json
  report.md
  trace/
  screenshots/
  dom/
  logs/
  artifacts/
    index.json
```

Suggested `run.json` sections:

- `run`
- `request`
- `active_deck`
- `journey`
- `steps`
- `artifacts`
- `signals`

Each step should capture:

- `step_id`
- `action`
- `url`
- `viewport`
- `screenshot_path`
- `dom_snapshot_path`
- `console_events`
- `network_events`
- `visible_modals`
- `element_bboxes`

## 5. Probe execution

Each probe analyzes the same evidence bundle and returns a structured result.

Day 1 probes:

- `modal`
- `upload`
- `mobile`

Probe execution can be:

- rules only
- VLM only
- hybrid

Day 1 should allow hybrid composition but can ship with simple deterministic heuristics first where appropriate.

Each probe should also receive active deck context so it can prioritize known risky areas.

## 6. Aggregation and reporting

The aggregator merges probe outputs into a single report.

Responsibilities:

- normalize severity
- deduplicate overlapping findings
- sort by impact
- attach evidence references
- highlight missing signals

The aggregator must also produce textualized evidence so a non-multimodal coding agent can consume visual findings.

Examples of textualized evidence:

- what the user-visible UI looked like
- what interaction caused the state
- what uncertainty came from missing signals
- what deck or slide expectation was relevant to the current finding

The HTML report should be read-only and optional. Day 1 does not require a rich control surface.

## 7. Terminal logging

The CLI must emit a compact progress log for humans.

Minimum terminal output should include:

- target, journey, focus, and output directory
- resolved deck and slide
- step progression
- high-level signals observed at each step
- final findings summary with severity
- final artifact paths

This terminal stream is not the canonical machine contract. It is the first human-visible feedback channel.

## Why this architecture

This design keeps the system aligned with the "assist, do not replace" philosophy:

- Playwright remains the browser execution layer
- VLMs remain optional analysis engines
- the main coding agent remains the repair engine
- this product owns the orchestration boundary
- deck guidance improves continuity without becoming a hidden chat-memory system
- lightweight deck/comment authoring UI remains out of the Day 1 runtime path
