---
scenario_id: hero-bbox-check
scenario_version: '1'
query: verify hero-heading bbox stays inside the viewport on mobile
description: >-
  Checks that the hero heading is visible and its bounding box is fully inside the viewport on a
  mobile-sized screen (no horizontal overflow).
generated_at: '2026-05-04T01:13:55.327Z'
generated_by: openai:gpt-5-mini
viewport: mobile
expectations:
  - Hero heading is visible on the page
  - >-
    Hero heading bounding box is fully inside the mobile viewport with a small padding (no
    left/right overflow)
  - Layout does not crop or push the hero heading outside the readable content column
steps:
  - kind: click
    uiprobe: nav-home
  - kind: wait_visible
    uiprobe: hero-heading
    timeout_ms: 3000
  - kind: snapshot
    label: hero-mobile-initial
  - kind: wait
    ms: 250
  - kind: snapshot
    label: hero-mobile-stable
assertions:
  - kind: selector_visible
    uiprobe: hero-heading
    description: Hero heading must be rendered and visible on the page
  - kind: bbox_within_viewport
    uiprobe: hero-heading
    padding_px: 12
    description: >-
      Hero heading bounding box must be fully inside the viewport with 12px padding to prevent any
      left/right overflow on mobile
---

# hero-bbox-check

> verify hero-heading bbox stays inside the viewport on mobile

## Notes

Checks that the hero heading is visible and its bounding box is fully inside the viewport on a mobile-sized screen (no horizontal overflow).

Edit the frontmatter above to change the plan, then re-run with:

```sh
uiprobe ask --scenario hero-bbox-check
```

## Expectations

- Hero heading is visible on the page
- Hero heading bounding box is fully inside the mobile viewport with a small padding (no left/right overflow)
- Layout does not crop or push the hero heading outside the readable content column

## Why this scenario exists

(Add prose here so future readers understand the intent. The agent reads only the
frontmatter; this section is for humans.)
