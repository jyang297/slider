import yaml from "js-yaml";

import type { ScenarioPlan } from "./contract.js";
import { validatePlan } from "./store.js";

const FRONTMATTER_RE = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n([\s\S]*))?$/;

interface ParsedSkill {
  plan: ScenarioPlan;
  body: string;
}

/**
 * Parse a `.md` scenario file with YAML frontmatter.
 *
 * Format:
 *   ---
 *   scenario_id: ...
 *   query: ...
 *   steps:
 *     - kind: click
 *       uiprobe: foo
 *   ---
 *
 *   # Free-form body
 *   ...notes the human or agent has written...
 */
export function parseSkill(source: string): ParsedSkill {
  const match = source.match(FRONTMATTER_RE);
  if (!match) {
    throw new Error("scenario .md must start with YAML frontmatter (--- ... ---)");
  }
  const yamlText = match[1];
  const body = (match[2] ?? "").trim();
  let parsed: unknown;
  try {
    parsed = yaml.load(yamlText);
  } catch (error) {
    throw new Error(`invalid YAML frontmatter: ${error instanceof Error ? error.message : String(error)}`);
  }
  const plan = validatePlan(parsed);
  return { plan, body };
}

/**
 * Serialize a ScenarioPlan to a `.md` skill file. The body is a generated
 * "Notes" section the user can edit; the plan itself lives in the frontmatter.
 *
 * Round-trip: parseSkill(formatSkill(plan)) preserves the plan. Body content
 * supplied via the `body` arg is preserved on save.
 */
export function formatSkill(plan: ScenarioPlan, body?: string): string {
  // Order frontmatter fields predictably so diffs are clean.
  const ordered: Record<string, unknown> = {};
  ordered.scenario_id = plan.scenario_id;
  ordered.scenario_version = plan.scenario_version;
  ordered.query = plan.query;
  if (plan.description) ordered.description = plan.description;
  if (plan.generated_at) ordered.generated_at = plan.generated_at;
  if (plan.generated_by) ordered.generated_by = plan.generated_by;
  if (plan.target) ordered.target = plan.target;
  if (plan.viewport !== undefined) ordered.viewport = plan.viewport;
  if (plan.expectations && plan.expectations.length > 0) ordered.expectations = plan.expectations;
  ordered.steps = plan.steps;
  if (plan.assertions && plan.assertions.length > 0) ordered.assertions = plan.assertions;

  const yamlBody = yaml.dump(ordered, {
    indent: 2,
    lineWidth: 100,
    noRefs: true,
    sortKeys: false,
  });
  const trimmedBody = (body ?? defaultSkillBody(plan)).trimEnd();
  return `---\n${yamlBody}---\n\n${trimmedBody}\n`;
}

function defaultSkillBody(plan: ScenarioPlan): string {
  const lines: string[] = [];
  lines.push(`# ${plan.scenario_id}`);
  lines.push("");
  lines.push(`> ${plan.query}`);
  lines.push("");
  lines.push("## Notes");
  lines.push("");
  if (plan.description) {
    lines.push(plan.description);
    lines.push("");
  }
  lines.push("Edit the frontmatter above to change the plan, then re-run with:");
  lines.push("");
  lines.push("```sh");
  lines.push(`uiprobe ask --scenario ${plan.scenario_id}`);
  lines.push("```");
  if (plan.expectations && plan.expectations.length > 0) {
    lines.push("");
    lines.push("## Expectations");
    lines.push("");
    for (const item of plan.expectations) lines.push(`- ${item}`);
  }
  lines.push("");
  lines.push("## Why this scenario exists");
  lines.push("");
  lines.push("(Add prose here so future readers understand the intent. The agent reads only the");
  lines.push("frontmatter; this section is for humans.)");
  return lines.join("\n");
}
