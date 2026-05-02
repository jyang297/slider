# Intentional defects in this lab

Each bug below should be detectable by ui-probe (some are already covered by the existing
`ui-debugger-lab` recipe; some need new probes).

## 1. Hero heading misaligned (visual)
- File: `app/globals.css`
- Selector: `[data-uiprobe="hero-heading"]`
- Bug: `transform: translateX(-140px) translateY(18px)` pushes the heading outside the readable column.
- Existing probe: `hero_heading_misaligned` (signal `bbox_off_center`, tolerance 0.22).

## 2. Broken modal trigger (interaction)
- File: `app/components/BrokenModalTrigger.tsx`
- Selector: `[data-uiprobe="broken-modal-trigger"]`
- Bug: click handler dispatches a custom event but never opens any surface.
- Existing probe: `broken-trigger` check — `secondary_modal_visible` stays false after the click.

## 3. Submit not gated on upload (state sync)
- File: `app/components/ComposerModal.tsx`
- Selector: `[data-uiprobe="submit-button"]`
- Bug: `<button data-uiprobe="submit-button">Post</button>` has no `disabled` binding to `uploading`.
  Visible upload-loading + enabled submit appear together.
- Existing probe: `upload` check — both `upload_loading_visible` and `submit_button_enabled` in the same step.

## 4. Bottom action bar visible under modal on mobile (layout layering)
- File: `app/globals.css` (z-index) + `app/components/BottomActionBar.tsx` (always rendered)
- Selector: `[data-uiprobe="bottom-action-bar"]`
- Bug: bar stays `position: fixed` and visible while a modal is open.
- Existing probe: `mobile` check — `modal_visible` and `bottom_action_bar_visible` co-occur on mobile viewport.

## 5. Hydration mismatch (Next.js-specific)
- File: `app/components/LiveStatus.tsx`
- Selector: `[data-uiprobe="live-status"]`
- Bug: branches on `typeof window !== "undefined"` directly inside render, so SSR HTML
  ("Loading… (server)") differs from client HTML ("Live (client)") on first paint.
- Probe (NOT YET WIRED): would need a recipe check that scans `step.console_events` for
  "Hydration failed" / "Text content does not match server-rendered HTML" warnings.

## 6. Oversized badge (visual smell, low priority)
- File: `app/globals.css`
- Selector: `.badge`
- Bug: `transform: scale(1.15)` makes the orange "TOO MUCH BADGE" overflow the card flow.
- Probe: not specifically targeted today; could be added as a tracked-bbox check.
