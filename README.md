# ui-probe

TypeScript-first UI debugger. Drives a target UI with Playwright, runs the
declared probes (visual, modal, upload, mobile), and emits an agent-readable
report plus per-probe artifacts.

## Current scope

- deck-driven slide resolution
- session-focus injection
- Playwright-backed `create-post` journey
- desktop + mobile capture
- agent-readable outputs: `report.json`, `report.md`, `artifacts/index.json`
- local fixture for deterministic runs

## Quick start

```bash
npm install
npx playwright install chromium
npm run build

node dist/cli.js review \
  --target "file://$PWD/fixtures/community-platform.html" \
  --journey create-post \
  --focus modal,upload,mobile \
  --deck community-platform-core \
  --session-focus "Pay extra attention to the composer modal on mobile."
```

Artifacts land in `.uiprobe/runs/latest/`.

## Local lab page

Deterministic test page with one intentional bad heading, one working modal
trigger, and one broken trigger:

```bash
node dist/cli.js review \
  --target "file://$PWD/test-site/index.html" \
  --journey create-post \
  --focus visual,modal,upload,mobile \
  --deck ui-debugger-lab \
  --session-focus "Prioritize the bad heading and the broken modal button." \
  --output .uiprobe/runs/test-lab
```

## Docs

- [docs/ui-debugger-product-overview.md](docs/ui-debugger-product-overview.md) — what the tool is and who it's for
- [docs/ui-debugger-day1-spec.md](docs/ui-debugger-day1-spec.md) — Day 1 scope
- [docs/ui-debugger-architecture.md](docs/ui-debugger-architecture.md) — package layout
- [docs/ui-debugger-contracts.md](docs/ui-debugger-contracts.md) — agent-readable input/output contracts
- [docs/ui-debugger-deck.md](docs/ui-debugger-deck.md) — deck + slide + session-focus model
- [docs/ui-debugger-implementation-plan.md](docs/ui-debugger-implementation-plan.md) — first implementation sequence
- [docs/ui-debugger-try-it.md](docs/ui-debugger-try-it.md) — first internal trial flow
