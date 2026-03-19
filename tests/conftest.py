from __future__ import annotations

import json
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient

from skill_manager.api import create_app
from skill_manager.application.service import SkillManagerService
from skill_manager.bootstrap import build_skill_manager_service


def project_root() -> Path:
    return Path(__file__).resolve().parents[1]


@pytest.fixture
def registry_root() -> Path:
    return project_root() / "examples" / "registry"


@pytest.fixture
def feedback_db(tmp_path: Path) -> Path:
    return tmp_path / "feedback.sqlite3"


@pytest.fixture
def service(registry_root: Path, feedback_db: Path) -> SkillManagerService:
    return build_skill_manager_service(registry_root=registry_root, feedback_db_path=feedback_db)


@pytest.fixture
def client(service: SkillManagerService) -> TestClient:
    return TestClient(create_app(service))


def write_skill(
    root: Path,
    *,
    layer_path: str,
    manifest: dict,
    prompt: str = "Prompt: {{input_text}}",
    examples: list[dict] | None = None,
    evals: list[dict] | None = None,
) -> None:
    skill_dir = root / layer_path
    skill_dir.mkdir(parents=True, exist_ok=True)
    (skill_dir / "skill.yaml").write_text(yaml.safe_dump(manifest, sort_keys=False), encoding="utf-8")
    (skill_dir / "prompt.md").write_text(prompt, encoding="utf-8")
    (skill_dir / "examples.jsonl").write_text(
        "\n".join(json.dumps(item) for item in (examples or [{"input": "example"}])),
        encoding="utf-8",
    )
    (skill_dir / "evals.jsonl").write_text(
        "\n".join(json.dumps(item) for item in (evals or [{"input": "example", "expected_skill": manifest["id"]}])),
        encoding="utf-8",
    )
