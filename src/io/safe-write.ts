import os from "node:os";
import path from "node:path";

/**
 * Read-only invariant: slider NEVER writes to user source code.
 *
 * Allowed write roots, in priority order:
 *   1. <rootDir>/.slider/                  — run artifacts (screenshots, reports, traces)
 *   2. <rootDir>/decks/                    — deck guidance authored by user/agent
 *      (also the user's configured `decks_root` if it lives elsewhere)
 *   3. ~/.slider/                          — user-level config + credentials
 *   4. <os.tmpdir()>                       — playwright fixture buffers etc
 *
 * Anything outside these roots is a contract violation. The calling agent
 * owns code edits; slider observes and reports.
 */

const HOME_CONFIG_DIR = path.join(os.homedir(), ".slider");

export interface AllowedWriteRoots {
  rootDir: string;
  decksRoot: string;
}

export function buildAllowedWriteRoots(roots: AllowedWriteRoots): string[] {
  return [
    path.resolve(roots.rootDir, ".slider"),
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
      `slider write-policy violation: refusing to write to ${attemptedPath}.\n` +
        `Allowed roots:\n  ${allowedRoots.join("\n  ")}\n` +
        "slider is read-only on user source code; the calling agent owns edits.",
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
