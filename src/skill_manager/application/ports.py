from __future__ import annotations

from typing import Protocol

from ..domain.models import FeedbackEvent, FeedbackSummary, SkillDefinition


class SkillRegistryPort(Protocol):
    def reload(self) -> None:
        ...

    def list_all(self) -> list[SkillDefinition]:
        ...

    def resolve_for(self, team_scope: str | None, runtime_scope: str | None) -> list[SkillDefinition]:
        ...

    def get(self, skill_id: str, team_scope: str | None, runtime_scope: str | None) -> SkillDefinition | None:
        ...


class FeedbackStorePort(Protocol):
    def record(self, event: FeedbackEvent) -> None:
        ...

    def summary_for(self, skill_id: str) -> FeedbackSummary:
        ...
