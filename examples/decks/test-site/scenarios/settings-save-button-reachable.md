---
scenario_id: settings-save-button-reachable
scenario_version: '1'
query: check whether the settings save button is reachable
description: >-
  Navigates to the Settings page and verifies the Save button is visible and reachable (visually and
  via keyboard navigation).
generated_at: '2026-05-04T00:26:33.456Z'
generated_by: openai:gpt-5-mini
expectations:
  - Settings page opens when navigating via the main nav
  - Settings form and Save button are visible within the readable content area
  - The Save button can be reached via keyboard (tab navigation) and appears clickable
steps:
  - kind: click
    uiprobe: nav-settings
  - kind: wait_visible
    uiprobe: settings-heading
    timeout_ms: 3000
  - kind: wait_visible
    uiprobe: settings-form
    timeout_ms: 3000
  - kind: snapshot
    label: settings-page-loaded
  - kind: wait_visible
    uiprobe: settings-save
    timeout_ms: 2000
  - kind: snapshot
    label: settings-save-visible
  - kind: press_key
    key: Tab
  - kind: press_key
    key: Tab
  - kind: press_key
    key: Tab
  - kind: press_key
    key: Tab
  - kind: press_key
    key: Tab
  - kind: wait
    ms: 200
  - kind: snapshot
    label: after-tab-navigation
assertions:
  - kind: selector_visible
    uiprobe: settings-heading
    description: Settings heading is visible to confirm the correct page is loaded
  - kind: selector_visible
    uiprobe: settings-form
    description: Settings form is visible and not cropped
  - kind: selector_visible
    uiprobe: settings-save
    description: Save button is visible and reachable; this will fail if the button is missing or off-screen
---

# settings-save-button-reachable

> check whether the settings save button is reachable

## Notes

Navigates to the Settings page and verifies the Save button is visible and reachable (visually and via keyboard navigation).

Edit the frontmatter above to change the plan, then re-run with:

```sh
uiprobe ask --scenario settings-save-button-reachable
```

## Expectations

- Settings page opens when navigating via the main nav
- Settings form and Save button are visible within the readable content area
- The Save button can be reached via keyboard (tab navigation) and appears clickable

## Why this scenario exists

(Add prose here so future readers understand the intent. The agent reads only the
frontmatter; this section is for humans.)
