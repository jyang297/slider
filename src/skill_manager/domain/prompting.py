from __future__ import annotations

import re
from typing import Any

from .errors import PromptRenderError


PROMPT_VAR_PATTERN = re.compile(r"\{\{\s*([a-zA-Z0-9_\.]+)\s*\}\}")


def required_prompt_variables(template: str) -> set[str]:
    return set(PROMPT_VAR_PATTERN.findall(template))


def render_prompt(template: str, context: dict[str, Any]) -> str:
    missing = [var for var in required_prompt_variables(template) if var not in context]
    if missing:
        raise PromptRenderError(f"missing prompt variables: {', '.join(sorted(missing))}")

    def replace(match: re.Match[str]) -> str:
        key = match.group(1)
        return str(context[key])

    return PROMPT_VAR_PATTERN.sub(replace, template)
