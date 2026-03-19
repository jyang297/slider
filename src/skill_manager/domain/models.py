from __future__ import annotations

from enum import Enum
from typing import Any
from uuid import uuid4

from pydantic import BaseModel, Field, field_validator, model_validator


class Layer(str, Enum):
    GLOBAL = "global"
    TEAM = "team"
    RUNTIME = "runtime"


class SelectionMode(str, Enum):
    BEST = "best"


class ExecutionStatus(str, Enum):
    SELECTED = "selected"
    NO_MATCH = "no_match"


class ModelProfile(BaseModel):
    family: str
    reasoning_level: str
    context_window_tier: str
    cost_tier: str
    provider_preferences: list[str] = Field(default_factory=list)
    capabilities: list[str] = Field(default_factory=list)


class ModelConstraints(BaseModel):
    required_capabilities: list[str] = Field(default_factory=list)
    provider_allowlist: list[str] = Field(default_factory=list)
    provider_denylist: list[str] = Field(default_factory=list)
    max_cost_tier: str | None = None
    max_latency_tier: str | None = None


class SkillExample(BaseModel):
    input: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class EvalCase(BaseModel):
    input: str
    expected_skill: str
    layer_scope: dict[str, str] = Field(default_factory=dict)
    runtime: str | None = None
    available_tools: list[str] = Field(default_factory=list)
    context_vars: dict[str, Any] = Field(default_factory=dict)


class SkillManifest(BaseModel):
    id: str
    version: str
    layer: Layer
    owner: str
    intent_tags: list[str] = Field(default_factory=list)
    description: str
    trigger_examples: list[str] = Field(default_factory=list)
    input_schema: dict[str, Any] = Field(default_factory=dict)
    output_schema: dict[str, Any] = Field(default_factory=dict)
    required_tools: list[str] = Field(default_factory=list)
    compatible_runtimes: list[str] = Field(default_factory=list)
    model_constraints: ModelConstraints = Field(default_factory=ModelConstraints)
    recommended_model_profile: ModelProfile
    preconditions: list[str] = Field(default_factory=list)
    postconditions: list[str] = Field(default_factory=list)
    handoff_tags: list[str] = Field(default_factory=list)
    priority: int = 0
    deprecated: bool = False
    fallback_skill_ids: list[str] = Field(default_factory=list)
    prompt_template: str | None = None

    @field_validator("id", "version", "owner")
    @classmethod
    def non_empty_strings(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("value must not be empty")
        return value

    @field_validator("intent_tags", "required_tools", "compatible_runtimes", mode="before")
    @classmethod
    def normalize_string_lists(cls, value: Any) -> list[str]:
        if value is None:
            return []
        return [str(item).strip().lower() for item in value if str(item).strip()]

    @model_validator(mode="after")
    def validate_fallbacks(self) -> "SkillManifest":
        if self.deprecated and not self.fallback_skill_ids:
            raise ValueError("deprecated skills must define fallback_skill_ids")
        return self


class LayerScope(BaseModel):
    team: str | None = None
    runtime: str | None = None


class SelectionConstraints(BaseModel):
    max_cost_tier: str | None = None
    max_latency_tier: str | None = None
    provider_allowlist: list[str] = Field(default_factory=list)
    provider_denylist: list[str] = Field(default_factory=list)
    required_capabilities: list[str] = Field(default_factory=list)


class SelectionRequest(BaseModel):
    input: str | dict[str, Any]
    runtime: str
    available_tools: list[str] = Field(default_factory=list)
    layer_scope: LayerScope = Field(default_factory=LayerScope)
    mode: SelectionMode = SelectionMode.BEST
    constraints: SelectionConstraints = Field(default_factory=SelectionConstraints)
    context_vars: dict[str, Any] = Field(default_factory=dict)

    @field_validator("runtime")
    @classmethod
    def normalize_runtime(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("available_tools", mode="before")
    @classmethod
    def normalize_tools(cls, value: Any) -> list[str]:
        if value is None:
            return []
        return [str(item).strip().lower() for item in value if str(item).strip()]

    def normalized_text(self) -> str:
        if isinstance(self.input, str):
            return self.input
        fragments = [f"{key}: {value}" for key, value in sorted(self.input.items())]
        return "\n".join(fragments)

    def prompt_context(self) -> dict[str, Any]:
        context = {
            "input": self.input,
            "input_text": self.normalized_text(),
            "runtime": self.runtime,
            "available_tools": ", ".join(self.available_tools),
        }
        if isinstance(self.input, dict):
            context.update(self.input)
        context.update(self.context_vars)
        return context


class SkillDefinition(BaseModel):
    manifest: SkillManifest
    prompt_template: str
    examples: list[SkillExample]
    evals: list[EvalCase]
    path: str
    scope: str

    @property
    def id(self) -> str:
        return self.manifest.id

    @property
    def version(self) -> str:
        return self.manifest.version

    @property
    def layer(self) -> Layer:
        return self.manifest.layer


class SkillCandidate(BaseModel):
    skill_id: str
    version: str
    layer: Layer
    scope: str
    score: float
    confidence: float
    reason_codes: list[str] = Field(default_factory=list)


class ExecutionPlan(BaseModel):
    plan_id: str = Field(default_factory=lambda: str(uuid4()))
    status: ExecutionStatus = ExecutionStatus.SELECTED
    selected_skill: str | None = None
    selected_skill_version: str | None = None
    recommended_model_profile: ModelProfile | None = None
    rendered_prompt_payload: dict[str, Any] = Field(default_factory=dict)
    required_tools: list[str] = Field(default_factory=list)
    confidence: float = 0.0
    reason_codes: list[str] = Field(default_factory=list)
    alternatives: list[SkillCandidate] = Field(default_factory=list)


class FeedbackEvent(BaseModel):
    plan_id: str
    selected_skill: str
    accepted: bool
    execution_status: str
    latency_ms: int | None = None
    cost: float | None = None
    human_score: float | None = None
    notes: str | None = None


class FeedbackSummary(BaseModel):
    skill_id: str
    total_events: int = 0
    accepted_ratio: float = 0.0
    average_human_score: float | None = None
    execution_success_ratio: float = 0.0


class SelectionDiagnostics(BaseModel):
    rejection_reasons: dict[str, int] = Field(default_factory=dict)
    candidate_scores: list[SkillCandidate] = Field(default_factory=list)
