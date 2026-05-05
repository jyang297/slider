---
scenario_id: no-element-overflows-viewport
scenario_version: "1"
query: "every uiprobe-tagged element is fully visible inside the viewport"
description: "Layout-regression canary. Fails if any tracked element gets pushed off-screen by transforms, fixed widths, or breakpoint bugs."
expectations:
  - Every tracked element has a bbox fully within the current viewport
  - No element is clipped at top/bottom/left/right
steps:
  - kind: snapshot
    label: baseline
assertions:
  - kind: bbox_within_viewport
    uiprobe: brand
    description: brand bbox fits inside the viewport (no clipping or off-screen overflow)
  - kind: bbox_within_viewport
    uiprobe: composer-cancel
    description: composer-cancel bbox fits inside the viewport (no clipping or off-screen overflow)
  - kind: bbox_within_viewport
    uiprobe: composer-modal
    description: composer-modal bbox fits inside the viewport (no clipping or off-screen overflow)
  - kind: bbox_within_viewport
    uiprobe: composer-submit
    description: composer-submit bbox fits inside the viewport (no clipping or off-screen overflow)
  - kind: bbox_within_viewport
    uiprobe: composer-textarea
    description: composer-textarea bbox fits inside the viewport (no clipping or off-screen overflow)
  - kind: bbox_within_viewport
    uiprobe: composer-trigger
    description: composer-trigger bbox fits inside the viewport (no clipping or off-screen overflow)
---

# no-element-overflows-viewport

> Auto-written by `slider init`. Each tagged element gets a bbox check.

## Notes

As you add new `data-uiprobe="..."` attributes to uiprobe-test-site, append matching
`bbox_within_viewport` assertions here so they're covered automatically:

```yaml
- kind: bbox_within_viewport
  uiprobe: my-new-thing
```

This scenario is what catches the 'fixed-width with translate(-110px) pushes
the heading off the left edge on mobile' class of regression — `selector_visible`
alone misses it because Playwright considers the element visible even when
transformed off-screen.
