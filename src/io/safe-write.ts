import os from "node:os";
import path from "node:path";

/**
 * Read-only invariant: uiprobe NEVER writes to user source code.
 *
 * Allowed write roots, in priority order:
 *   1. <rootDir>/.uiprobe/                 — run artifacts (screenshots, reports, traces)
 *   2. <rootDir>/decks/                    — deck guidance authored by user/agent
 *      (also the user's configured `decks_root` if it lives elsewhere)
 *   3. ~/.uiprobe/                         — user-level config + credentials
 *   4. <os.tmpdir()>                       — playwright fixture buffers etc
 *
 * Anything outside these roots is a contract violation. The calling agent
 * owns code edits; uiprobe observes and reports.
 */

const HOME_CONFIG_DIR = path.join(os.homedir(), ".uiprobe");

export interface AllowedWriteRoots {
  rootDir: string;
  decksRoot: string;
}

export function buildAllowedWriteRoots(roots: AllowedWriteRoots): string[] {
  return [
    path.resolve(roots.rootDir, ".uiprobe"),
    path.resolve(roots.decksRoot),
    HOME_CONFIG_DIR,
    os.tmpdir(),
  ];
}

export class WritePolicyViolation extends Error {
  constructor(
    public readonly attemptedPath: string,
    public readonly allowedRoots: readonly string[],
  ) {
    super(
      `uiprobe write-policy violation: refusing to write to ${attemptedPath}.\n` +
        `Allowed roots:\n  ${allowedRoots.join("\n  ")}\n` +
        "uiprobe is read-only on user source code; the calling agent owns edits.",
    );
    this.name = "WritePolicyViolation";
  }
}

export function assertWritePathAllowed(targetPath: string, allowedRoots: readonly string[]): void {
  const resolved = path.resolve(targetPath);
  for (const root of allowedRoots) {
    if (resolved === root) return;
    if (resolved.startsWith(root + path.sep)) return;
  }
  throw new WritePolicyViolation(resolved, allowedRoots);
}
