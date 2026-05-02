#!/usr/bin/env bash
# Claude Code PostToolUse hook: when an Edit/Write/MultiEdit hits a UI file,
# remind the agent to run ui-probe before claiming the task done.
#
# Stdin: JSON envelope from Claude Code with the tool name and tool_input.
# Stdout: gets injected into the assistant's context (kept short on purpose).

set -euo pipefail

input="$(cat)"

# Extract the affected file path. Edit/Write put it in tool_input.file_path;
# MultiEdit also uses file_path. Fall back to empty.
file_path="$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty' 2>/dev/null || true)"

if [ -z "$file_path" ]; then
  exit 0
fi

case "$file_path" in
  *.tsx|*.jsx|*.html|*.htm)
    cat <<EOF
[uiprobe] UI file edited: $file_path
          Before claiming this task done, run: npx uiprobe review
          Read the resulting report.md and address any high-severity findings.
EOF
    ;;
esac
