# Agent instructions

This project uses **ui-probe** for visual / interaction regression checks. Coding agents (Claude
Code, Cursor, etc.) should follow the rules below when working in this repo.

## When to run ui-probe

Run it whenever you've changed:
- Any file under `app/` (or whatever your `source_root` is in `uiprobe.config.json`)
- Any `.tsx`, `.jsx`, or component-level `.css`/`.module.css`
- Any prop, handler, or markup that affects a `data-uiprobe`-tagged element

You don't need to run it for pure type changes, README edits, or test-only changes.

## How to run it

From the repo root:

```sh
npx uiprobe review
```

That's the entire command. With `uiprobe.config.json` at the repo root, the deck, recipe, source
root, and target are inferred. No flags needed in the common case.

If you want only the changes since a specific commit:

```sh
npx uiprobe review --since HEAD~1
```

The CLI will print the run id, the resolved deck/recipe/journey/target, and the paths to:

- `report.md` — read this first
- `report.json` — structured findings (use this if you're triaging programmatically)
- `artifacts/index.json` — screenshot and DOM snapshot index

## What to do with the output

1. Open `report.md`.
2. For each finding with `severity: high` or `critical`, fix the underlying code.
3. Re-run `npx uiprobe review`. Confirm the finding is gone.
4. If a `## 🆕 Surfaces without guidance` section appeared, add a short note describing the new
   surface to the matching slide in `decks/<deck-id>/slides.json` (`speaker_notes` field), then
   commit. This keeps future agent runs grounded.
5. Only mark your task complete when no high-severity findings remain.

## Adding a new UI element that ui-probe should track

Add a `data-uiprobe` attribute with a stable kebab-case name:

```tsx
<button data-uiprobe="save-draft" onClick={onSave}>Save draft</button>
```

The next `npx uiprobe review` will:
- Auto-discover the new selector via the source scanner
- Auto-track its bounding box for visual checks
- Surface it as a "new surface" prompt the first time, so a human (or you) can describe what it's
  for in `speaker_notes`

You do **not** need to edit `recipes/<id>/recipe.json` for new selectors. Only edit the recipe
when you're adding a new *behavior check* (a new `journey` step or a new `check`).

## Hook (optional)

`.claude/settings.json` in this directory contains a `PostToolUse` hook that prints a reminder
after any `.tsx` / `.jsx` edit. It does not auto-run ui-probe (that would be too slow per-edit).
You're expected to run ui-probe yourself before claiming the task done.
