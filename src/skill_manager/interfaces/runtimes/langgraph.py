from __future__ import annotations

from typing import Any

from ...domain.models import ExecutionPlan, LayerScope, SelectionConstraints, SelectionRequest
from .base import RuntimeAdapter


class LangGraphRuntimeAdapter(RuntimeAdapter):
    def to_selection_request(self, payload: dict[str, Any]) -> SelectionRequest:
        return SelectionRequest(
            input=payload.get("input") or payload.get("messages") or "",
            runtime="langgraph",
            available_tools=payload.get("available_tools", []),
            layer_scope=LayerScope.model_validate(payload.get("layer_scope", {})),
            constraints=SelectionConstraints.model_validate(payload.get("constraints", {})),
            context_vars=payload.get("context_vars", {}),
        )

    def inject_plan(self, payload: dict[str, Any], plan: ExecutionPlan) -> dict[str, Any]:
        state = dict(payload)
        state["skill_plan"] = plan.model_dump(mode="json")
        state["selected_skill"] = plan.selected_skill
        state["recommended_model_profile"] = (
            plan.recommended_model_profile.model_dump(mode="json")
            if plan.recommended_model_profile
            else None
        )
        return state
