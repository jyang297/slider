# UI Debugger Deck Design

This document defines the deck model for UI debugging. The goal is to let the system remember what each interface is supposed to be and use that knowledge in future debugging runs.

## Why decks exist

The product is based on a presentation-like mental model:

- the product or workflow is a `deck`
- each page, modal, drawer, sheet, or popout is a `slide`
- each slide contains `speaker notes`
- a debugging run loads the relevant deck context before reviewing the interface

This keeps the debugger from answering only based on whatever appears in the latest screenshot.

## Relationship to the original memory idea

The original target-bound memory design still exists conceptually, but it is now expressed through decks.

- long-term memory becomes `deck + slides + speaker notes`
- short-term memory becomes `session focus`

This keeps the usage environment the same:

- local CLI
- Playwright-based evidence collection
- machine-readable report output
- main coding agent as the repair engine

## Core objects

### Deck

A deck is the long-term interface knowledge base for one product surface family.

Suggested fields:

```json
{
  "deck_id": "community-platform-core",
  "name": "Community Platform Core",
  "app_id": "community-platform",
  "goal": "Keep key interactive surfaces correct across desktop and mobile.",
  "global_guidance": [
    "Treat composer and upload flows as high-risk surfaces.",
    "Favor correctness of interaction state over visual completeness."
  ],
  "style_rules": [
    "Primary actions must remain visually dominant.",
    "Modal footer actions must not compete with secondary actions."
  ],
  "interaction_principles": [
    "Disabled, loading, and success transitions must be explicit.",
    "Modal dismissal behavior must be predictable."
  ]
}
```

### Slide

A slide represents one interface surface.

Suggested fields:

```json
{
  "slide_id": "composer-modal",
  "deck_id": "community-platform-core",
  "surface_type": "modal",
  "route_pattern": "/feed",
  "surface_id": "composer-modal",
  "title": "Composer Modal",
  "expected_outcome": "A user can create a post safely and understand upload state at each step.",
  "target_elements": [
    "composer text area",
    "media picker",
    "upload preview",
    "submit button"
  ],
  "special_checks": [
    "Verify submit disabled-to-enabled transition after upload readiness.",
    "Verify modal dismissal after successful post submission."
  ],
  "recent_changes": [
    "Upload preview layout changed recently on mobile."
  ],
  "known_risks": [
    "Upload-ready state may drift from visible loading indicator."
  ]
}
```

### Speaker Notes

Speaker notes are the per-slide hidden guidance used during debugging.

Suggested fields:

- what matters most
- what is easy to miss
- where AI should pay extra attention
- what correctness means for this slide
- what should trigger deeper interaction checks

### Session Focus

Session focus is the short-term, current-run note supplied by the developer.

Example:

```json
{
  "session_focus": [
    "Pay extra attention to the composer modal on mobile.",
    "Confirm whether upload state still regressed after the latest refactor."
  ]
}
```

## Long-term vs short-term context

The system should combine:

- deck-level long-term guidance
- slide-level long-term guidance
- current developer focus for this run
- current journey and target
- current observed evidence

This prevents the debugger from focusing only on surface-level visual presence.

## Recall behavior

For Day 1:

- load the requested deck
- resolve the most relevant slide for the current target
- inject slide speaker notes into the run
- merge session focus on top of slide guidance

Day 1 does not need embeddings or semantic retrieval.

## How decks influence debugging

Deck context should affect:

- probe priority
- attention steering
- special interaction checks
- response framing
- whether a finding is considered a mismatch against expected behavior

Deck context must not override observed evidence. It is guidance, not ground truth.

## Required transparency

Each run should report:

- which deck was loaded
- which slide matched
- what speaker notes were active
- what session focus was added

This prevents hidden prompt behavior.

