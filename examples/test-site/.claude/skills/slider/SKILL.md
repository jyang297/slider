---
name: slider
description: UI debugger — read-only browser tester. Use when the user reports a UI bug, layout glitch, mobile-only issue, or asks to verify a flow in a real browser.
---

# slider — UI debugger

Read-only browser tester. You edit code; slider tells you what's broken.

## When to use slider

- User reports a UI bug, layout glitch, mobile-only issue, or broken interaction
- User asks "does X still work" / "verify Y" — anything that needs a real browser
- After UI edits, before claiming the task is done

## Before you edit any UI: read the deck

The user's expectations live in `decks/<deck-id>/slides.json`. Each slide is one
interface (page / modal / panel). Before editing a UI component, find the slide
whose `route_pattern` (or `surface_id`, for modals) matches what you're about
to touch, and read its `speaker_notes` and `special_checks`. Those entries are
the user's stated rules — color preferences, layout invariants, "don't break X".

Also check `decks/<deck-id>/deck.json` for `global_guidance` (rules that apply
across the whole app).

If the user just told you "make the home page colorful", and `slides.json` for
the home slide already says "landing page should be colorful", you're not
discovering a new requirement — you're executing an existing one. After the
edit, `slider review` will judge your output against that same note.

## Three commands

```sh
slider review                                         # run the configured deck
slider ask "verify Escape closes the composer modal"  # ad-hoc plan, generated + run
slider judge "is the hero heading aligned correctly?" # vision check on latest screenshots
```

Output: `.slider/runs/latest/report.md` (humans) + `report.json` (you).
Screenshots: `.slider/runs/latest/artifacts/screenshots/*.png`.

## After you edit: capture new intent

If a finding surfaces something the user cares about that wasn't in the deck
yet (e.g., they said "the submit button should always stay visible"), write
that as a one-line note in the relevant slide's `speaker_notes` so the next
`slider review` enforces it. The deck is the project's growing contract.

## Read-only contract

slider NEVER edits source. After running, read `report.md`, then make code edits yourself based on findings.

## Stuck?

- `slider config doctor` — verify API keys + model are set
- `slider ui` — web dashboard at http://localhost:4321
