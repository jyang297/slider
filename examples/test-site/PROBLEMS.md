# Intentional defects

This app has bugs planted on purpose. Use them to exercise uiprobe's review,
ask, judge, and interactive flows. Each is keyed to a `data-uiprobe`-tagged
element so the scanner picks it up.

## 1. Hero heading misaligned (visual, home page)
- **Location:** `app/page.tsx` + `app/globals.css`
- **Selector:** `[data-uiprobe="hero-heading"]`
- **Bug:** CSS applies `transform: translateX(-110px)` and a fixed 540px width,
  pushing the heading off the left edge of its readable column.
- **Detect via:** `uiprobe ask "is the hero heading positioned correctly?"`
  or a recipe check using `bbox_off_center`.

## 2. Submit not gated on upload (state sync, composer modal)
- **Location:** `app/components/ComposerModal.tsx`
- **Selector:** `[data-uiprobe="composer-submit"]`
- **Bug:** the Post button has no `disabled={uploading}` binding. While the
  upload-loading pill is visible, submit is still clickable.
- **Detect via:** a recipe check that flags
  `upload_loading_visible AND submit_button_enabled` co-occurring, or
  `uiprobe ask "if I'm uploading a file, can I still click Post?"`.

## 3. Delete confirmation does nothing (broken interaction, post detail)
- **Location:** `app/components/DeleteConfirmModal.tsx`
- **Selector:** `[data-uiprobe="delete-confirm"]`
- **Bug:** the Delete button's onClick is a no-op. The modal stays open
  forever and the post is not removed.
- **Detect via:** `uiprobe ask "verify clicking Delete in the confirm modal
  actually deletes the post"`.

## 4. Top nav overflows on mobile (layout, all pages)
- **Location:** `app/globals.css` (the `@media (max-width: 640px)` block)
- **Selector:** `[data-uiprobe="composer-trigger"]` overlaps `[data-uiprobe="user-menu-trigger"]`
- **Bug:** on viewports ≤ 640px, the right-side action group is offset by
  `left: 12px` which makes the New post button sit on top of the user menu.
- **Detect via:** `uiprobe ask "on mobile, does the user menu overlap the New
  post button?"` (run with `--headed` so you can see it visually).

## 5. Missing label association (a11y, settings page)
- **Location:** `app/settings/page.tsx`
- **Selector:** `[data-uiprobe="settings-display-name"]`
- **Bug:** the "Display name" label is rendered as a `<span>`, not a
  `<label htmlFor="...">`. Screen readers can't associate it with the input.
- **Detect via:** `uiprobe ask "are all form inputs on the Settings page
  properly associated with labels?"`.

## 6. Unknown post id renders blank (empty state, dynamic route)
- **Location:** `app/posts/[id]/page.tsx`
- **Selector:** `[data-uiprobe="post-not-found"]`
- **Bug:** when the id doesn't match any known post (e.g. `/posts/zzz`), the
  page renders an empty `<main>` instead of a proper 404. The user gets a
  visually blank surface with no error.
- **Detect via:** `uiprobe ask "what happens when I navigate to a post that
  doesn't exist?"` (the model can be fed the URL to try via the plan).

## What you can use this app for

- **`uiprobe review`** with a recipe authored against these surfaces — runs
  the same checks every time (good for regression).
- **`uiprobe ask`** — generate one-shot scenarios for any of the bugs above.
  No recipe edits needed.
- **`uiprobe judge`** — manual VLM gut-check of a captured run. Type a
  question, the model answers using your guidance + the screenshots.
- **`uiprobe review --interactive`** — headed Chromium pauses at each unack'd
  surface for you to type a guidance note inline.
