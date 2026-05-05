import { randomUUID } from "node:crypto";

import type { Page } from "playwright";

import { appendSlideSpeakerNote } from "../decks/prompt.js";
import { loadKnownSurfaces, saveKnownSurfaces } from "../decks/surfaces.js";
import type { ActiveDeckContext } from "../models.js";
import type { Recipe } from "../recipes/contract.js";

export interface InteractiveDeps {
  onSnapshotComplete: (args: {
    stepId: string;
    visibleSurfaces: string[];
  }) => Promise<void>;
  dispose: () => Promise<void>;
}

interface SetupArgs {
  page: Page;
  recipe: Recipe;
  deck: ActiveDeckContext;
  deckRoot: string;
  viewportName: string;
}

const PAGE_FUNCTION_NAME = "__uiprobe_submitNote";

const PAGE_OVERLAY_SCRIPT = `
window.__uiprobe_showOverlay = function(args) {
  const { id, name, kind, selectors, hint } = args;

  // Find a matching element to highlight (best-effort).
  let target = null;
  for (const sel of selectors) {
    try {
      const candidate = document.querySelector(sel);
      if (candidate) { target = candidate; break; }
    } catch (e) { /* invalid selector — skip */ }
  }

  if (target) {
    target.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  }

  const rect = target ? target.getBoundingClientRect() : null;
  const highlight = document.createElement("div");
  if (rect) {
    Object.assign(highlight.style, {
      position: "fixed",
      left: rect.left + "px",
      top: rect.top + "px",
      width: rect.width + "px",
      height: rect.height + "px",
      border: "3px solid #ffb648",
      borderRadius: "4px",
      boxShadow: "0 0 0 9999px rgba(11, 16, 24, 0.4)",
      pointerEvents: "none",
      zIndex: "2147483646",
      transition: "all 80ms ease-out",
    });
    document.body.appendChild(highlight);
  }

  const overlay = document.createElement("div");
  Object.assign(overlay.style, {
    position: "fixed",
    top: "24px",
    right: "24px",
    width: "360px",
    background: "#141c25",
    color: "#d8e1ec",
    border: "1px solid #243042",
    borderRadius: "10px",
    padding: "16px",
    boxShadow: "0 24px 60px rgba(0, 0, 0, 0.45)",
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
    fontSize: "13px",
    zIndex: "2147483647",
  });
  overlay.innerHTML = \`
    <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#7a8a9d;">
      \${kind}
    </div>
    <div style="font-family:ui-monospace,'SF Mono',Menlo,monospace;font-size:14px;margin-top:2px;color:#d8e1ec;">
      \${name}
    </div>
    \${hint ? \`<div style="font-family:ui-monospace,'SF Mono',Menlo,monospace;font-size:11px;color:#7a8a9d;margin-top:4px;">\${hint}</div>\` : ""}
    \${target || selectors.length === 0 ? "" : \`<div style="margin-top:8px;color:#ff6b6b;font-size:12px;">⚠ no element matched in current DOM — describing from name only</div>\`}
    <textarea
      id="uiprobe-note"
      placeholder="Describe this surface in one sentence (Cmd+Enter to save, Esc to skip)…"
      rows="3"
      style="width:100%;margin-top:10px;background:#0e141b;color:#d8e1ec;border:1px solid #243042;border-radius:6px;padding:8px;font:inherit;resize:vertical;"
    ></textarea>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;">
      <button id="uiprobe-skip" style="background:#1a2330;color:#d8e1ec;border:1px solid #243042;border-radius:6px;padding:6px 12px;font:inherit;cursor:pointer;">Skip</button>
      <button id="uiprobe-save" style="background:#4ea1ff;color:#0a121b;border:1px solid #4ea1ff;border-radius:6px;padding:6px 12px;font:inherit;cursor:pointer;font-weight:600;">Save</button>
    </div>
  \`;
  document.body.appendChild(overlay);

  const textarea = overlay.querySelector("#uiprobe-note");
  const saveBtn = overlay.querySelector("#uiprobe-save");
  const skipBtn = overlay.querySelector("#uiprobe-skip");
  let resolved = false;

  function cleanup() {
    if (highlight && highlight.parentNode) highlight.remove();
    if (overlay.parentNode) overlay.remove();
    document.removeEventListener("keydown", onKey);
  }
  function submit(note) {
    if (resolved) return;
    resolved = true;
    cleanup();
    window.${PAGE_FUNCTION_NAME}(id, note);
  }
  function onKey(event) {
    if (event.key === "Escape") { event.preventDefault(); submit(null); }
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      const v = textarea.value.trim();
      submit(v.length ? v : null);
    }
  }
  saveBtn.addEventListener("click", () => {
    const v = textarea.value.trim();
    submit(v.length ? v : null);
  });
  skipBtn.addEventListener("click", () => submit(null));
  document.addEventListener("keydown", onKey);
  textarea.focus();
};
`;

interface ResolveEntry {
  resolve: (note: string | null) => void;
  reject: (error: Error) => void;
}

function selectorListFor(
  name: string,
  recipe: Recipe,
  deck: ActiveDeckContext,
): { kind: string; selectors: string[]; hint: string | null; displayName: string } {
  if (name === deck.slide_id) {
    return {
      kind: deck.surface_type || "page",
      selectors: [],
      hint: null,
      displayName: deck.slide_id,
    };
  }
  const modal = recipe.tracked_modals.find((entry) => entry.name === name);
  if (modal) {
    const selectors = recipe.selectors[modal.selector] ?? [`[data-uiprobe='${name}']`];
    return { kind: "modal", selectors, hint: selectors[0] ?? null, displayName: name };
  }
  const selectors = [`[data-uiprobe='${name}']`, `#${name}`];
  return { kind: "modal", selectors, hint: selectors[0], displayName: name };
}

export async function setupInteractiveSession(args: SetupArgs): Promise<InteractiveDeps> {
  const { page, recipe, deck, deckRoot, viewportName } = args;
  const pending = new Map<string, ResolveEntry>();
  let disposed = false;

  await page.exposeFunction(PAGE_FUNCTION_NAME, (id: string, note: string | null) => {
    const entry = pending.get(id);
    if (entry) {
      pending.delete(id);
      entry.resolve(note);
    }
  });

  await page.addInitScript({ content: PAGE_OVERLAY_SCRIPT });
  // Re-add for the already-loaded page (initScript runs only on new navigations).
  await page.evaluate(PAGE_OVERLAY_SCRIPT);

  // Forward page console errors so silent failures aren't silent.
  page.on("pageerror", (error) => {
    console.error(`[slider] interactive page error: ${error.message}`);
  });

  page.on("close", () => {
    disposed = true;
    for (const entry of pending.values()) {
      entry.reject(new Error("page closed before prompt resolved"));
    }
    pending.clear();
  });

  // Load known surfaces once; updated in-memory after each ack.
  const known = new Set(await loadKnownSurfaces(deckRoot, deck.deck_id));

  async function promptForSurface(name: string): Promise<string | null> {
    const meta = selectorListFor(name, recipe, deck);
    const id = randomUUID();
    const promptPromise = new Promise<string | null>((resolve, reject) => {
      pending.set(id, { resolve, reject });
    });
    await page.evaluate(
      ({ id, name, kind, selectors, hint }) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (window as unknown as { __uiprobe_showOverlay: (a: unknown) => void }).__uiprobe_showOverlay({
          id,
          name,
          kind,
          selectors,
          hint,
        });
      },
      { id, name: meta.displayName, kind: meta.kind, selectors: meta.selectors, hint: meta.hint },
    );
    try {
      return await promptPromise;
    } catch {
      return null;
    }
  }

  async function persist(name: string, note: string): Promise<void> {
    await appendSlideSpeakerNote({
      deckRoot,
      deckId: deck.deck_id,
      slideId: deck.slide_id,
      note: `${name}: ${note}`,
    });
    deck.speaker_notes = [...deck.speaker_notes, `${name}: ${note}`];
  }

  async function ack(name: string): Promise<void> {
    if (known.has(name)) return;
    known.add(name);
    await saveKnownSurfaces(deckRoot, deck.deck_id, [...known]);
  }

  async function onSnapshotComplete(snapshot: { stepId: string; visibleSurfaces: string[] }): Promise<void> {
    if (disposed) return;
    // Run only on the first viewport pass — mobile re-runs same surfaces and would double-prompt.
    if (viewportName !== "desktop") return;
    for (const name of snapshot.visibleSurfaces) {
      if (known.has(name)) continue;
      if (disposed) return;
      console.error(`[slider] interactive: prompting for surface '${name}' (step ${snapshot.stepId})`);
      try {
        const note = await promptForSurface(name);
        if (note) await persist(name, note);
      } catch (error) {
        // The most common cause is the page being closed mid-prompt. Anything
        // else (selector not matchable, exposeFunction lost, etc.) we surface
        // so failures aren't silent.
        if (disposed) return;
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[slider] interactive prompt failed for '${name}': ${message}`);
        return;
      }
      await ack(name);
    }
  }

  return {
    onSnapshotComplete,
    dispose: async () => {
      disposed = true;
      for (const entry of pending.values()) {
        entry.reject(new Error("session disposed"));
      }
      pending.clear();
    },
  };
}
