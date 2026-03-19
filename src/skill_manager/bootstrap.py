from __future__ import annotations

from pathlib import Path

from .application.service import SkillManagerService
from .infrastructure.feedback.sqlite import SQLiteFeedbackStore
from .infrastructure.registry.file import FileSkillRegistry


def build_skill_manager_service(
    registry_root: str | Path,
    feedback_db_path: str | Path,
    low_confidence_threshold: float = 0.45,
    feedback_min_samples: int = 5,
) -> SkillManagerService:
    return SkillManagerService(
        registry=FileSkillRegistry(registry_root),
        feedback_store=SQLiteFeedbackStore(feedback_db_path),
        low_confidence_threshold=low_confidence_threshold,
        feedback_min_samples=feedback_min_samples,
    )
