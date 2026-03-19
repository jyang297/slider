from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

from ...domain.models import ExecutionPlan, SelectionRequest


class RuntimeAdapter(ABC):
    @abstractmethod
    def to_selection_request(self, payload: dict[str, Any]) -> SelectionRequest:
        raise NotImplementedError

    @abstractmethod
    def inject_plan(self, payload: dict[str, Any], plan: ExecutionPlan) -> dict[str, Any]:
        raise NotImplementedError
