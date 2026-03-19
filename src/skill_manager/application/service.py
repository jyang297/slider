from __future__ import annotations

from ..domain.models import ExecutionPlan, FeedbackEvent, SelectionDiagnostics, SelectionRequest
from .evaluation import EvaluationResult, evaluate_router
from .ports import FeedbackStorePort, SkillRegistryPort
from .router import SkillRouter


class SkillManagerService:
    def __init__(
        self,
        registry: SkillRegistryPort,
        feedback_store: FeedbackStorePort,
        low_confidence_threshold: float = 0.45,
        feedback_min_samples: int = 5,
    ):
        self.registry = registry
        self.feedback_store = feedback_store
        self.router = SkillRouter(
            registry=self.registry,
            feedback_store=self.feedback_store,
            low_confidence_threshold=low_confidence_threshold,
            feedback_min_samples=feedback_min_samples,
        )

    def select(self, request: SelectionRequest) -> tuple[ExecutionPlan, SelectionDiagnostics]:
        return self.router.select(request)

    def record_feedback(self, event: FeedbackEvent) -> None:
        self.feedback_store.record(event)

    def evaluate(self) -> EvaluationResult:
        return evaluate_router(self.router)
