from __future__ import annotations

from pathlib import Path

import pytest

from skill_manager.domain.errors import ManifestValidationError
from skill_manager.infrastructure.registry.file import FileSkillRegistry

from .conftest import write_skill


def base_manifest(skill_id: str, layer: str = "global") -> dict:
    return {
        "id": skill_id,
        "version": "1.0.0",
        "layer": layer,
        "owner": "tests",
        "description": f"{skill_id} description",
        "intent_tags": [skill_id],
        "trigger_examples": [f"use {skill_id}"],
        "input_schema": {},
        "output_schema": {},
        "required_tools": [],
        "compatible_runtimes": [],
        "model_constraints": {
            "required_capabilities": ["classification"],
            "provider_allowlist": ["openai"],
            "provider_denylist": [],
            "max_cost_tier": "medium",
            "max_latency_tier": "balanced",
        },
        "recommended_model_profile": {
            "family": "general",
            "reasoning_level": "medium",
            "context_window_tier": "medium",
            "cost_tier": "low",
            "provider_preferences": ["openai"],
            "capabilities": ["classification"],
        },
        "preconditions": [],
        "postconditions": [],
        "handoff_tags": [],
        "priority": 0,
        "deprecated": False,
        "fallback_skill_ids": [],
    }


def test_sample_registry_loads_all_skills(registry_root: Path) -> None:
    registry = FileSkillRegistry(registry_root)
    assert len(registry.list_all()) == 6


def test_layer_resolution_prefers_team_override(registry_root: Path) -> None:
    registry = FileSkillRegistry(registry_root)
    resolved = {skill.id: skill for skill in registry.resolve_for(team_scope="support", runtime_scope="http")}
    assert resolved["support-triage"].version == "1.2.0"


def test_duplicate_version_conflict_raises(tmp_path: Path) -> None:
    manifest = base_manifest("dup-skill")
    write_skill(tmp_path, layer_path="global/dup-skill-a", manifest=manifest)
    write_skill(tmp_path, layer_path="global/dup-skill-b", manifest=manifest)

    with pytest.raises(ManifestValidationError, match="duplicate skill version"):
        FileSkillRegistry(tmp_path)


def test_missing_required_field_raises(tmp_path: Path) -> None:
    manifest = base_manifest("broken-skill")
    del manifest["owner"]
    write_skill(tmp_path, layer_path="global/broken-skill", manifest=manifest)

    with pytest.raises(ManifestValidationError, match="owner"):
        FileSkillRegistry(tmp_path)


def test_invalid_fallback_reference_raises(tmp_path: Path) -> None:
    manifest = base_manifest("deprecated-skill")
    manifest["deprecated"] = True
    manifest["fallback_skill_ids"] = ["missing-skill"]
    write_skill(tmp_path, layer_path="global/deprecated-skill", manifest=manifest)

    with pytest.raises(ManifestValidationError, match="fallback skill missing-skill"):
        FileSkillRegistry(tmp_path)


def test_path_layer_mismatch_raises(tmp_path: Path) -> None:
    manifest = base_manifest("team-skill", layer="runtime")
    write_skill(tmp_path, layer_path="team/support/team-skill", manifest=manifest)

    with pytest.raises(ManifestValidationError, match="does not match path layer"):
        FileSkillRegistry(tmp_path)
