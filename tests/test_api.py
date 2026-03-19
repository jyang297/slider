from __future__ import annotations

from fastapi.testclient import TestClient

from skill_manager.application.service import SkillManagerService
from skill_manager.api import create_app
from skill_manager.bootstrap import build_skill_manager_service
from skill_manager.interfaces.runtimes.langgraph import LangGraphRuntimeAdapter

from .conftest import write_skill
from .test_registry import base_manifest


def test_http_select_matches_langgraph_adapter(service, client) -> None:
    payload = {
        "input": "Review this diff and list any bugs or missing tests.",
        "available_tools": ["repo_search", "diff_reader"],
        "context_vars": {},
    }
    adapter = LangGraphRuntimeAdapter()
    request = adapter.to_selection_request(payload)
    direct_plan, _ = service.select(request)

    response = client.post("/v1/select", json=request.model_dump(mode="json"))
    response.raise_for_status()
    body = response.json()
    http_plan = body["plan"]

    assert http_plan["selected_skill"] == direct_plan.selected_skill
    assert http_plan["selected_skill_version"] == direct_plan.selected_skill_version
    assert http_plan["recommended_model_profile"] == direct_plan.recommended_model_profile.model_dump(mode="json")


def test_http_feedback_returns_summary(client) -> None:
    response = client.post(
        "/v1/feedback",
        json={
            "plan_id": "plan-feedback",
            "selected_skill": "research-brief",
            "accepted": True,
            "execution_status": "success",
            "human_score": 4.0,
        },
    )
    response.raise_for_status()
    body = response.json()
    assert body["status"] == "recorded"
    assert body["summary"]["skill_id"] == "research-brief"
    assert body["summary"]["total_events"] == 1


def test_http_prompt_render_error_returns_422(tmp_path, feedback_db) -> None:
    manifest = base_manifest("missing-var")
    write_skill(
        tmp_path,
        layer_path="global/missing-var",
        manifest=manifest,
        prompt="Need {{customer_name}} and {{input_text}}",
    )
    service = build_skill_manager_service(registry_root=tmp_path, feedback_db_path=feedback_db)
    client = TestClient(create_app(service))

    response = client.post(
        "/v1/select",
        json={
            "input": "hello",
            "runtime": "http",
            "available_tools": [],
            "layer_scope": {},
            "mode": "best",
            "constraints": {},
            "context_vars": {},
        },
    )
    assert response.status_code == 422
    assert "customer_name" in response.json()["detail"]
