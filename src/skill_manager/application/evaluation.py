from __future__ import annotations

from dataclasses import dataclass

from ..domain.models import SelectionRequest
from .router import SkillRouter


@dataclass
class EvaluationResult:
    total_cases: int
    passed_cases: int

    @property
    def top1_accuracy(self) -> float:
        if not self.total_cases:
            return 0.0
        return self.passed_cases / self.total_cases


def evaluate_router(router: SkillRouter) -> EvaluationResult:
    total = 0
    passed = 0
    definitions = router.registry.list_all()
    for definition in definitions:
        for case in definition.evals:
            total += 1
            request = SelectionRequest(
                input=case.input,
                runtime=(case.runtime or "langgraph"),
                available_tools=case.available_tools,
                layer_scope=case.layer_scope,
                context_vars=case.context_vars,
            )
            plan, _ = router.select(request)
            if plan.selected_skill == case.expected_skill:
                passed += 1
    return EvaluationResult(total_cases=total, passed_cases=passed)
