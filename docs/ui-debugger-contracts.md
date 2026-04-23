# UI Debugger Agent Contracts

This document defines the minimum contract shapes for Day 1.

## Review request

```json
{
  "target": "http://localhost:3000/feed",
  "journey": "create-post",
  "focus": ["modal", "upload", "mobile"],
  "output_dir": ".uiprobe/runs/latest",
  "deck_id": "community-platform-core",
  "session_focus": [
    "Pay extra attention to the composer modal on mobile."
  ],
  "viewport_mode": "desktop_and_mobile"
}
```

## Terminal log contract

The CLI should print a compact, stable human-facing log stream.

Minimum sections:

- run header:
  - target
  - journey
  - focus
  - output directory
- deck resolution:
  - deck id
  - slide id
  - match reason
- step progress:
  - step id
  - label
  - key observed signals
- final summary:
  - finding severity and title
  - output paths

Example:

```text
[uiprobe] target: file:///.../test-site/index.html
[uiprobe] journey: create-post
[uiprobe] deck: ui-debugger-lab
[uiprobe] slide: lab-modal (declared journey + focus affinity)
[uiprobe] desktop-step_01 loaded surface | signals=bottom_action_bar_visible,hero_heading_misaligned
[uiprobe] desktop-step_02 modal opened | signals=modal_visible,upload_loading_visible,submit_button_enabled
[uiprobe] findings:
  HIGH   Secondary modal trigger did not launch anything
  HIGH   Submit remained enabled while upload was still loading
```

## Deck

```json
{
  "deck_id": "community-platform-core",
  "app_id": "community-platform",
  "goal": "Keep key interactive surfaces correct across desktop and mobile.",
  "global_guidance": [
    "Treat composer and upload flows as high-risk surfaces."
  ]
}
```

## Slide

```json
{
  "slide_id": "composer-modal",
  "deck_id": "community-platform-core",
  "surface_type": "modal",
  "route_pattern": "/feed",
  "surface_id": "composer-modal",
  "speaker_notes": [
    "Pay special attention to upload readiness on mobile.",
    "Verify modal footer action state transitions."
  ]
}
```

## Step artifact

```json
{
  "step_id": "step_03",
  "label": "open composer modal",
  "action": "click",
  "url": "http://localhost:3000/feed",
  "viewport": {
    "name": "desktop",
    "width": 1440,
    "height": 960
  },
  "screenshot_path": "screenshots/desktop_step_03.png",
  "dom_snapshot_path": "dom/step_03.html",
  "console_events": [],
  "network_summary": {
    "requests": 3,
    "failed_requests": 0
  },
  "active_slide_id": "composer-modal",
  "visible_modals": [
    {
      "name": "create-post",
      "selector": "[data-testid='composer-modal']"
    }
  ],
  "element_bboxes": [
    {
      "name": "submit_button",
      "selector": "[data-testid='composer-submit']",
      "bbox": [1180, 860, 140, 40]
    }
  ]
}
```

## Probe result

```json
{
  "probe_id": "modal",
  "score": 0.68,
  "issues": [
    {
      "issue_id": "modal-001",
      "step_id": "step_03",
      "region": "composer.modal.footer.submit_button",
      "bbox": [1180, 860, 140, 40],
      "severity": "high",
      "confidence": 0.84,
      "finding": "Submit button remains enabled while upload validation is unresolved.",
      "visual_observation": "The footer submit button appears active while the attachment preview still shows a loading state.",
      "interaction_observation": "The issue appears immediately after file selection while the composer modal remains open.",
      "state_observation": "No explicit upload-ready signal is present, so readiness was inferred from visible loading UI.",
      "deck_context": [
        "Composer modal slide says to verify upload readiness before submit activation."
      ],
      "likely_root_cause": "state_sync",
      "evidence_refs": [
        "screenshots/desktop_step_03.png",
        "trace/trace.zip"
      ],
      "suggested_followup": [
        "Disable submit until upload validation resolves.",
        "Add a stable signal for upload-ready state."
      ]
    }
  ]
}
```

## Aggregated report

```json
{
  "run_id": "run_2026_04_21_001",
  "summary": "4 findings across modal, upload, and mobile probes.",
  "active_deck": {
    "deck_id": "community-platform-core",
    "slide_id": "composer-modal",
    "session_focus": [
      "Pay extra attention to the composer modal on mobile."
    ]
  },
  "active_guidance": [
    {
      "source": "slide_speaker_notes",
      "value": "Verify upload readiness before submit activation."
    }
  ],
  "top_findings": [
    {
      "finding_id": "modal-001",
      "title": "Submit enabled before upload is ready",
      "severity": "high",
      "confidence": 0.84,
      "finding": "Submit button remained actionable before upload validation completed.",
      "visual_observation": "Loading UI remained visible in the attachment preview while the footer CTA looked enabled.",
      "interaction_observation": "The issue appeared after selecting a file in the composer modal.",
      "state_observation": "No stable upload-ready signal was detected."
    }
  ],
  "missing_signals": [
    "Add a stable signal for upload-ready state in the composer modal."
  ],
  "artifacts": {
    "report_md": "report.md",
    "trace": "trace/trace.zip",
    "index": "artifacts/index.json"
  }
}
```

## Markdown handoff

Each run must also produce `report.md`.

`report.md` should contain:

- summary
- active deck and slide
- top findings
- per-step observations
- missing signals
- suggested follow-ups
- artifact references

The Markdown report should be directly pasteable into a coding-agent session, issue, or PR comment.

## Runtime consumption model

The intended Day 1 consumption model is:

- humans watch terminal logs during execution
- agents call the CLI or API and consume `report.json`
- humans or agents resolve raw evidence through `artifacts/index.json`

The runtime should not require a dedicated UI for these tasks.

## Evidence index

Each run must also produce `artifacts/index.json`.

This file maps:

- finding ids to evidence refs
- step ids to artifact paths
- artifact types to files
- deck and slide ids to matched steps or findings

The goal is to prevent agents from guessing directory structure by themselves.

## Severity scale

Use only:

- `critical`
- `high`
- `medium`
- `low`

## Confidence scale

Use numeric confidence between `0.0` and `1.0`.

## Root cause category vocabulary

Use only:

- `state_sync`
- `layout`
- `focus_management`
- `missing_signal`
- `async_feedback`
- `network_error_surface`
- `unknown`

## Deferred authoring surface

Deck and comment authoring may later be exposed through a lightweight web UI.

That future UI is not part of the Day 1 execution contract.
