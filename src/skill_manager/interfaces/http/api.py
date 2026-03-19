from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException

from ...application.service import SkillManagerService
from ...bootstrap import build_skill_manager_service
from ...domain.errors import PromptRenderError, SkillManagerError
from ...domain.models import FeedbackEvent, SelectionRequest


def default_registry_root() -> Path:
    return Path(__file__).resolve().parents[4] / "examples" / "registry"


def default_feedback_db() -> Path:
    return Path(__file__).resolve().parents[4] / ".skill_manager" / "feedback.sqlite3"


@lru_cache(maxsize=1)
def build_service() -> SkillManagerService:
    registry_root = Path(os.environ.get("SKILL_MANAGER_REGISTRY_ROOT", default_registry_root()))
    feedback_db = Path(os.environ.get("SKILL_MANAGER_FEEDBACK_DB", default_feedback_db()))
    return build_skill_manager_service(registry_root=registry_root, feedback_db_path=feedback_db)


def get_service() -> SkillManagerService:
    return build_service()


def create_app(service: SkillManagerService | None = None) -> FastAPI:
    app = FastAPI(title="Skill Manager", version="0.1.0")
    bound_service = service

    def service_dependency() -> SkillManagerService:
        return bound_service or get_service()

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.post("/v1/select")
    def select_skill(
        request: SelectionRequest,
        manager: SkillManagerService = Depends(service_dependency),
    ) -> dict[str, object]:
        try:
            plan, diagnostics = manager.select(request)
        except PromptRenderError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except SkillManagerError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {
            "plan": plan.model_dump(mode="json"),
            "diagnostics": diagnostics.model_dump(mode="json"),
        }

    @app.post("/v1/feedback")
    def record_feedback(
        event: FeedbackEvent,
        manager: SkillManagerService = Depends(service_dependency),
    ) -> dict[str, object]:
        manager.record_feedback(event)
        summary = manager.feedback_store.summary_for(event.selected_skill)
        return {"status": "recorded", "summary": summary.model_dump(mode="json")}

    @app.get("/v1/evaluate")
    def evaluate(
        manager: SkillManagerService = Depends(service_dependency),
    ) -> dict[str, object]:
        result = manager.evaluate()
        return {
            "total_cases": result.total_cases,
            "passed_cases": result.passed_cases,
            "top1_accuracy": result.top1_accuracy,
        }

    return app


app = create_app()
