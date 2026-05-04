---
scenario_id: hero-heading-mobile-fits
scenario_version: '1'
query: >-
  verify the hero-heading on the home page does not overflow the viewport horizontally on mobile
  (390px)
description: >-
  Checks the hero heading on the home page is fully visible within the mobile (390px) viewport and
  does not overflow horizontally.
generated_at: '2026-05-04T00:52:12.928Z'
generated_by: openai:gpt-5-mini
expectations:
  - The app is on the home page
  - The hero heading is fully visible within the viewport on a 390px-wide mobile layout
  - There is no horizontal overflow or clipping of the hero heading
steps:
  - kind: click
    uiprobe: nav-home
  - kind: wait
    ms: 500
  - kind: wait_visible
    uiprobe: hero-heading
    timeout_ms: 3000
  - kind: snapshot
    label: mobile-390-hero-heading
  - kind: wait
    ms: 300
assertions:
  - kind: selector_visible
    uiprobe: hero-heading
    description: >-
      Hero heading must be fully visible (not clipped or overflowing horizontally) inside the
      readable content column on mobile
---

# hero-heading-mobile-fits

> verify the hero-heading on the home page does not overflow the viewport horizontally on mobile (390px)

## Notes

Checks the hero heading on the home page is fully visible within the mobile (390px) viewport and does not overflow horizontally.

Edit the frontmatter above to change the plan, then re-run with:

```sh
uiprobe ask --scenario hero-heading-mobile-fits
```

## Expectations

- The app is on the home page
- The hero heading is fully visible within the viewport on a 390px-wide mobile layout
- There is no horizontal overflow or clipping of the hero heading

## Why this scenario exists

(Add prose here so future readers understand the intent. The agent reads only the
frontmatter; this section is for humans.)
