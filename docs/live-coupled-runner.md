# Live-coupled runner (deferred)

## Why this exists

Today's flow is **probe → annotate later**. The runner takes screenshots, the user
annotates surfaces in the web UI gallery (Phase 6) using the captured stills.
That's good for static layout defects, but it can't catch interaction-only
surfaces — hover states, focus rings, modal-open animations, scroll-only-visible
elements — because they aren't fully captured by stills.

The live-coupled runner pauses Playwright on each new surface, surfaces an
overlay inside the controlled browser, lets the user describe what they see in
real time, then resumes the journey. The user is looking at the actual element
in its actual state when typing. That's the killer feature this design enables.

We chose to ship Phase 6 (annotate-with-screenshots) first because it's ~1 day
versus ~2 days for live-coupled, and 80% of guidance gripes are answerable from
a still. Build this only if Phase 6 turns out to be insufficient.

## Architecture

### Mode flag

```sh
npx uiprobe review uiprobe-nextjs-lab --headed --interactive
```

- `--headed` — Playwright launches a visible Chromium window. Already supported
  by Playwright; just toggle `headless: false` in `runner/playwright.ts`.
- `--interactive` — turn on mid-journey pauses for new-surface prompts. Without
  this flag, `--headed` is just a "show the work" mode (no pauses).

These should also be settable from the web UI's Run button via a checkbox row.

### Pause/resume mechanism

Playwright is event-driven; it doesn't pause natively. We pause via an
**exposed function** that the page calls back into. The runner awaits a
promise that resolves when the page-side callback fires.

```ts
// runner/playwright.ts (new code, sketched)

async function setupInteractivePrompts(page: Page, deps: PromptDeps): Promise<void> {
  const pending = new Map<string, (note: string | null) => void>();

  await page.exposeFunction("__uiprobe_submitNote", (id: string, note: string | null) => {
    const resolve = pending.get(id);
    if (resolve) {
      pending.delete(id);
      resolve(note);
    }
  });

  deps.onNewSurface = async (surface: SurfaceMeta) => {
    if (deps.knownSurfaces.has(surface.name)) return;
    const id = randomUUID();
    const note = await new Promise<string | null>((resolve) => {
      pending.set(id, resolve);
      void page.evaluate(showOverlayInPage, { id, surface });
    });
    if (note) {
      await deps.persistNote(surface.name, note);
      deps.knownSurfaces.add(surface.name);
    }
  };
}
```

The runner then calls `deps.onNewSurface(...)` at the right moments:

- After every `click` step, when the resulting surface is measured and is
  classified as "new" (not in `.known-surfaces.json`).
- After every `snapshot` step that introduces newly-visible surfaces.
- Optionally before clicking, so the user describes the trigger button itself.

### In-page overlay

`showOverlayInPage` is JS that runs in the page's context. It:

1. Highlights the target element via a fixed-position overlay box matching the
   element's `getBoundingClientRect()`.
2. Renders a small dialog (textarea + save/skip buttons) anchored beside the
   highlight.
3. On submit, calls `window.__uiprobe_submitNote(id, note)` and removes the
   overlay.
4. Auto-removes itself after a configurable timeout (default 60s) so the run
   isn't stuck if the user walks away. Times out as a "skip".

```js
// page-side
function showOverlayInPage({ id, surface }) {
  const el = document.querySelector(surface.selectors[0]);
  if (!el) return window.__uiprobe_submitNote(id, null);
  const rect = el.getBoundingClientRect();
  const dialog = document.createElement("div");
  // …positioning, styling, textarea, two buttons…
  document.body.appendChild(dialog);
}
```

Critical: the dialog must be HIGH z-index, fixed-position, and remove itself
cleanly. It must not interfere with subsequent journey steps (Playwright
clicks, etc.) — so on submit, it removes itself before resolving.

### Persistence on the fly

When the user types and saves:

1. Append to `decks/<id>/slides.json` `speaker_notes` (already wired in
   `decks/prompt.ts:appendSlideSpeakerNote`).
2. Add to `.known-surfaces.json` (already wired in `decks/surfaces.ts`).
3. Update the in-memory `ActiveDeckContext.speaker_notes` so the rest of the
   run uses the new context.

Step 3 matters: the deck context is passed into every probe call. If the user
adds "the heading is intentionally misaligned" mid-journey, the agent's
heading-alignment check (which runs at the end of the journey) should see that
note in its deck_context.

### Edge cases

| Case | Handling |
| --- | --- |
| Browser closed mid-prompt | Playwright `page.on("close")` rejects the pending promise → treat as skip |
| Page navigated/refreshed | Overlay is gone; pending promise hangs. Mitigation: re-inject the overlay on `framenavigated` if the surface is still there, else skip after timeout |
| Multiple new surfaces in one step | Queue them; show one at a time. Don't batch — each surface gets its own visual highlight |
| Selector doesn't match anything | Skip the prompt, log a warning ("surface X has no matching element"), proceed |
| Surface scrolled out of view | `scrollIntoView({ behavior: "instant", block: "center" })` before drawing the highlight |
| User rapid-clicks Save twice | Disable the buttons after first click |

### Web UI integration

The web UI's Run button currently kicks off `npx uiprobe review …` headless.
Add a checkbox row beside Run:

```
[ ] Headed (show browser)
[ ] Interactive (prompt for new surfaces)
```

When `Interactive` is checked, the SSE stream gets a new event type:
`event: interactive-prompt` with `{ surfaceId, surfaceName, viewport, screenshot }`
— the web UI mirrors the in-browser overlay as a card in the sidebar (for
users who don't want to alt-tab to the Playwright window). They can answer
in either place.

### Estimated cost

| Task | Hours |
| --- | --- |
| `--headed` flag wiring | 0.5 |
| `exposeFunction` plumbing + pending-promise queue | 2 |
| In-page overlay (JS injected via `page.evaluate`) | 3 |
| Highlight box that tracks scroll/resize | 1 |
| Persistence + in-memory context update | 1 |
| Edge cases (browser close, refresh, queue) | 2 |
| Web UI integration (Interactive checkbox + mirror card) | 2 |
| **Total** | **~11.5 hr (~1.5 days)** |

### What you can lift from existing code

- `src/decks/prompt.ts` — has `appendSlideSpeakerNote` ready to call
- `src/decks/surfaces.ts` — has `loadKnownSurfaces` + `saveKnownSurfaces`
- `src/recipes/signal-eval.ts` — has bbox/visibility measurement utilities you
  can reuse to detect "is this surface present right now?"
- `src/core/discovery.ts` — already resolves the deck/recipe paths from config

The runner refactor is the biggest piece. Currently `runRecipeJourney` is a
straight-line iterator; the live-coupled version is the same iterator with
hooks at each step boundary.

## When to revisit

Build this if:
- Phase 6 (screenshot gallery) ships and users say "I can't tell from a still
  what this surface is supposed to do".
- A class of defect emerges that requires interaction context (hover-only,
  focus-only, mid-animation).
- You want to demo "the agent operates the site while the user types alongside"
  — which is genuinely a stronger narrative than "the agent ran, here's a
  gallery".
