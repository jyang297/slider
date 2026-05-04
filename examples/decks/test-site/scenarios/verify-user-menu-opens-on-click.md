---
scenario_id: verify-user-menu-opens-on-click
scenario_version: "1"
query: verify the user menu in the top nav opens when clicked
description: Click the user menu trigger; verify the popover.
target: http://localhost:3002
expectations:
  - User menu opens after click
steps:
  - kind: click
    uiprobe: user-menu-trigger
  - kind: wait_visible
    uiprobe: user-menu-pop
    timeout_ms: 2000
  - kind: snapshot
    label: open
assertions:
  - kind: selector_visible
    uiprobe: user-menu-pop
    description: popover visible
---

# Why this scenario exists

We added this after the team noticed the user menu was occasionally getting
swallowed by the click-outside handler. **DO NOT remove this scenario** —
it gates the v2 release. Owner: @riley.
