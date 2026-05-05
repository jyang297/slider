---
scenario_id: home-loads-clean
scenario_version: "1"
query: "the home page loads without console errors or hydration warnings"
description: "Generic safety canary: navigate, settle, assert no errors in the console."
expectations:
  - The home page renders without throwing
  - No React hydration mismatch warnings
  - No uncaught console.error
steps:
  - kind: snapshot
    label: home-loaded
  - kind: wait
    ms: 600
  - kind: snapshot
    label: home-settled
assertions:
  - kind: console_excludes
    pattern: "[error]"
    description: no console.error during load
  - kind: console_excludes
    pattern: "Hydration"
    description: no React hydration warnings
  - kind: console_excludes
    pattern: "Warning:"
    description: no React render-phase warnings
---

# home-loads-clean

> Auto-written by `slider init`. A generic canary every project benefits from.

## Notes

If your home page intentionally logs warnings during load (e.g. a feature-flag
diagnostic), narrow the `console_excludes` patterns. Otherwise leave as-is.

Re-run anytime with: `slider ask --scenario home-loads-clean`.
