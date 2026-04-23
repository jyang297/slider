# UI Debugger Agent Product Overview

This document introduces the UI debugger direction at a high level. It explains the product position, what problem it solves, and why the first version should stay narrow.

## Product introduction

The product is a UI debugging sidecar for coding agents.

It does not try to replace:

- Playwright
- visual language models
- Codex, Claude Code, or other coding agents
- existing test infrastructure

Instead, it helps those systems work together better for UI debugging.

In practical terms, it gives a main coding agent a reliable way to:

- run a deterministic browser journey
- collect replayable UI evidence
- analyze the same evidence from multiple debugging angles
- aggregate the findings into a compact handoff
- load long-term deck guidance for a specific interface target

The primary outputs must be readable by both:

- humans
- coding models that may not support image input

The human-facing surface for Day 1 is terminal output.

The agent-facing surface for Day 1 is a stable artifact bundle.

## Core idea

The product should be understood as a thin orchestration layer, not as a new all-in-one autonomous agent.

That means:

- Playwright is responsible for deterministic observation
- VLMs are responsible for visual interpretation
- the main coding agent is responsible for repair and follow-through
- this product is responsible for evidence packaging, probe orchestration, and structured handoff

This is the implementation meaning of the "lean on giants" philosophy.

## Why this exists

The first customer is the team itself. The immediate problem is not generic browser automation. The immediate problem is that:

- AI-generated UI tests miss the most important details
- coding agents are weak at detailed visual review
- browser automation often lacks enough signals to know what actually happened
- main sessions get polluted when debugging artifacts are fed back raw
- recurring interface concerns and intended interface behavior are lost in chat history instead of being attached to the target surface

The product addresses this by treating UI debugging as a sidecar workflow with strong evidence boundaries and deck-based interface knowledge.

It also keeps the first delivery surface intentionally small:

- users see progress and findings in terminal logs
- agents consume `report.json`, `report.md`, and `artifacts/index.json`
- deck and comment authoring UI is deferred until the core loop is proven

## Day 1 product shape

The first version should stay narrow:

- local CLI entrypoint
- Playwright-based web debugging
- desktop plus mobile emulation
- terminal-visible progress and result logs
- structured artifacts
- JSON and Markdown report output
- optional lightweight deck/comment UI later

It should not start as:

- a native desktop app
- a general crawler
- a full hosted control plane
- a general-purpose test platform
- a full authoring UI for decks and comments

## First customer scenario

The first target scenario is a community platform, similar in behavior to Reddit or Facebook.

That implies the debugger must handle:

- popout modals and layered overlays
- composer flows
- reply and reaction interactions
- file and media uploads
- optimistic UI updates
- mobile viewport bugs
- Android and iOS browser-like usage paths

## Product framing

The shortest internal framing is:

`A UI debugging sidecar for coding agents.`

The more detailed framing is:

`A deterministic browser evidence runner plus multi-probe review layer that prints usable terminal logs for humans and returns stable artifacts for coding agents without polluting the main session.`
