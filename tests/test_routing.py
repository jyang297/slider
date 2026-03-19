from __future__ import annotations

from pathlib import Path

import pytest

from skill_manager.application.service import SkillManagerService
from skill_manager.bootstrap import build_skill_manager_service
from skill_manager.domain.errors import PromptRenderError
from skill_manager.domain.models import FeedbackEvent, LayerScope, SelectionRequest

from .conftest import write_skill
from .test_registry import base_manifest


def test_code_review_requires_tools(service: SkillManagerService) -> None:
    request = SelectionRequest(
        input="Review this diff and point out regressions.",
        runtime="langgraph",
        available_tools=[],
    )
    plan, diagnostics = service.select(request)
    assert plan.status.value == "selected"
    assert plan.selected_skill != "code-review"
    assert diagnostics.rejection_reasons["TOOLS_MISSING"] >= 1


def test_runtime_specific_skill_is_selected_for_langgraph(service: SkillManagerService) -> None:
    request = SelectionRequest(
        input="Summarize this outage timeline for leadership.",
        runtime="langgraph",
        available_tools=["graph_inspector"],
    )
    plan, _ = service.select(request)
    assert plan.selected_skill == "incident-summary"


def test_team_override_changes_selected_version(service: SkillManagerService) -> None:
    request = SelectionRequest(
        input="Use the support SLA policy to triage this outage ticket.",
        runtime="http",
        available_tools=["ticket_lookup"],
        layer_scope=LayerScope(team="support"),
    )
    plan, _ = service.select(request)
    assert plan.selected_skill == "support-triage"
    assert plan.selected_skill_version == "1.2.0"


def test_low_confidence_request_returns_marker(service: SkillManagerService) -> None:
    request = SelectionRequest(input="please help", runtime="http")
    plan, _ = service.select(request)
    assert plan.selected_skill == "research-brief"
    assert "LOW_CONFIDENCE" in plan.reason_codes


def test_deprecated_skill_falls_back(service: SkillManagerService) -> None:
    request = SelectionRequest(
        input="Use the old legacy ticket router for this complaint.",
        runtime="http",
        available_tools=["ticket_lookup"],
    )
    plan, _ = service.select(request)
    assert plan.selected_skill == "support-triage"
    assert "SKILL_DEPRECATED" in plan.reason_codes
    assert "FALLBACK_APPLIED" in plan.reason_codes


def test_prompt_render_missing_variable_raises(tmp_path: Path) -> None:
    manifest = base_manifest("customer-greeter")
    write_skill(
        tmp_path,
        layer_path="global/customer-greeter",
        manifest=manifest,
        prompt="Hello {{customer_name}}, request: {{input_text}}",
    )
    service = build_skill_manager_service(registry_root=tmp_path, feedback_db_path=tmp_path / "feedback.sqlite3")

    request = SelectionRequest(input="Say hello", runtime="http")
    with pytest.raises(PromptRenderError, match="customer_name"):
        service.select(request)


def test_feedback_only_applies_after_threshold(service: SkillManagerService) -> None:
    request = SelectionRequest(
        input="Triage this customer outage ticket and suggest the next team.",
        runtime="http",
        available_tools=["ticket_lookup"],
    )
    baseline, _ = service.select(request)
    assert "FEEDBACK_CONFIRMED" not in baseline.reason_codes

    for index in range(4):
        service.record_feedback(
            FeedbackEvent(
                plan_id=f"plan-{index}",
                selected_skill="support-triage",
                accepted=True,
                execution_status="success",
                human_score=5.0,
            )
        )
    before_threshold, _ = service.select(request)
    assert "FEEDBACK_CONFIRMED" not in before_threshold.reason_codes

    service.record_feedback(
        FeedbackEvent(
            plan_id="plan-5",
            selected_skill="support-triage",
            accepted=True,
            execution_status="success",
            human_score=5.0,
        )
    )
    after_threshold, _ = service.select(request)
    assert "FEEDBACK_CONFIRMED" in after_threshold.reason_codes
    assert after_threshold.confidence > baseline.confidence
