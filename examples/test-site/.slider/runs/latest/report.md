# UI Probe Report

Run: run_10f980d7-19da-4b2b-9e98-2b1931e1128d
Deck: uiprobe-test-site
Slide: main
Recipe: uiprobe-test-site (v1), journey default
Recent change: none

## Summary

Captured 3 steps for main across desktop.

## Active Guidance

- [speaker_notes] main: landing page should be colorful

## Top Findings

## Browser evidence captured without high-confidence issues

- Severity: low
- Confidence: 0.63
- Finding: The Day 1 probes completed and did not produce a focused modal, upload, or mobile issue for this run.
- Visual observation: Screenshots and DOM snapshots were captured for the requested journey.
- Interaction observation: The debugger completed the supported create-post path across the configured viewports.
- State observation: This absence of findings does not prove correctness beyond the current probes.
- Root cause: none
- Deck context: main: landing page should be colorful
- Suggested follow-up:
  - Inspect the captured artifacts if you expected a regression.
  - Expand probe coverage or add stronger UI signals for this surface.

## Missing Signals

- mobile viewport skipped (pass --mobile to include)

## Artifacts

- report.json
- artifacts/index.json
- trace: see artifacts/index.json