from __future__ import annotations

from typing import Any

from jsonschema import ValidationError as JsonSchemaValidationError
from jsonschema import validate as validate_jsonschema

from ..domain.models import (
    ExecutionPlan,
    ExecutionStatus,
    SelectionDiagnostics,
    SelectionRequest,
    SkillCandidate,
    SkillDefinition,
)
from ..domain.prompting import render_prompt
from ..domain.ranking import COST_TIER_ORDER, LATENCY_TIER_ORDER, HybridRanker, tier_value
from .ports import FeedbackStorePort, SkillRegistryPort


class SkillRouter:
    def __init__(
        self,
        registry: SkillRegistryPort,
        feedback_store: FeedbackStorePort | None = None,
        low_confidence_threshold: float = 0.45,
        feedback_min_samples: int = 5,
    ):
        self.registry = registry
        self.feedback_store = feedback_store
        self.low_confidence_threshold = low_confidence_threshold
        self.ranker = HybridRanker(feedback_min_samples=feedback_min_samples)

    def select(self, request: SelectionRequest) -> tuple[ExecutionPlan, SelectionDiagnostics]:
        resolved = self.registry.resolve_for(
            team_scope=request.layer_scope.team,
            runtime_scope=request.layer_scope.runtime or request.runtime,
        )
        filtered, rejections = self._filter_candidates(request=request, candidates=resolved)
        if not filtered:
            plan = ExecutionPlan(
                status=ExecutionStatus.NO_MATCH,
                reason_codes=self._summarize_rejections(rejections),
                alternatives=[],
            )
            return plan, SelectionDiagnostics(rejection_reasons=rejections)

        ranked = self.ranker.rerank(
            query=request.normalized_text(),
            skills=filtered,
            feedback_lookup=self._feedback_summary,
        )
        candidates = [
            SkillCandidate(
                skill_id=skill.id,
                version=skill.version,
                layer=skill.layer,
                scope=skill.scope,
                score=round(score, 4),
                confidence=round(score, 4),
                reason_codes=list(reasons),
            )
            for skill, score, reasons in ranked[:5]
        ]
        best_skill, best_score, best_reasons = ranked[0]

        skill_to_emit, selection_reasons = self._resolve_deprecation(
            skill=best_skill,
            team_scope=request.layer_scope.team,
            runtime_scope=request.layer_scope.runtime or request.runtime,
            reason_codes=best_reasons,
        )
        prompt_payload = self._build_prompt_payload(skill_to_emit, request)
        reason_codes = list(selection_reasons)
        if best_score < self.low_confidence_threshold:
            reason_codes.append("LOW_CONFIDENCE")
        plan = ExecutionPlan(
            status=ExecutionStatus.SELECTED,
            selected_skill=skill_to_emit.id,
            selected_skill_version=skill_to_emit.version,
            recommended_model_profile=skill_to_emit.manifest.recommended_model_profile,
            rendered_prompt_payload=prompt_payload,
            required_tools=skill_to_emit.manifest.required_tools,
            confidence=round(best_score, 4),
            reason_codes=reason_codes,
            alternatives=candidates[1:4] if best_score < self.low_confidence_threshold else candidates[1:3],
        )
        diagnostics = SelectionDiagnostics(
            rejection_reasons=rejections,
            candidate_scores=candidates,
        )
        return plan, diagnostics

    def _filter_candidates(
        self,
        request: SelectionRequest,
        candidates: list[SkillDefinition],
    ) -> tuple[list[SkillDefinition], dict[str, int]]:
        accepted: list[SkillDefinition] = []
        rejections: dict[str, int] = {}

        for skill in candidates:
            reason = self._reject_reason(request=request, skill=skill)
            if reason:
                rejections[reason] = rejections.get(reason, 0) + 1
                continue
            accepted.append(skill)
        return accepted, rejections

    def _reject_reason(self, request: SelectionRequest, skill: SkillDefinition) -> str | None:
        compatible_runtimes = skill.manifest.compatible_runtimes
        if compatible_runtimes and request.runtime not in compatible_runtimes:
            return "RUNTIME_MISMATCH"

        required_tools = set(skill.manifest.required_tools)
        available_tools = set(request.available_tools)
        if not required_tools.issubset(available_tools):
            return "TOOLS_MISSING"

        if request.constraints.provider_allowlist:
            providers = set(skill.manifest.recommended_model_profile.provider_preferences)
            if providers and not providers.intersection(set(request.constraints.provider_allowlist)):
                return "PROVIDER_NOT_ALLOWED"

        denied = set(request.constraints.provider_denylist)
        if denied.intersection(skill.manifest.recommended_model_profile.provider_preferences):
            return "PROVIDER_DENIED"

        skill_denied = set(skill.manifest.model_constraints.provider_denylist)
        if skill_denied.intersection(set(request.constraints.provider_allowlist)):
            return "PROVIDER_POLICY_CONFLICT"

        required_capabilities = set(request.constraints.required_capabilities)
        profile_capabilities = set(skill.manifest.recommended_model_profile.capabilities)
        if required_capabilities and not required_capabilities.issubset(profile_capabilities):
            return "CAPABILITY_MISMATCH"

        constraint_capabilities = set(skill.manifest.model_constraints.required_capabilities)
        if constraint_capabilities and not constraint_capabilities.issubset(profile_capabilities):
            return "SKILL_MODEL_PROFILE_INVALID"

        if request.constraints.max_cost_tier is not None:
            request_cost = tier_value(COST_TIER_ORDER, request.constraints.max_cost_tier)
            skill_cost = tier_value(COST_TIER_ORDER, skill.manifest.recommended_model_profile.cost_tier)
            if request_cost is not None and skill_cost is not None and skill_cost > request_cost:
                return "COST_TIER_EXCEEDED"

        if request.constraints.max_latency_tier is not None:
            request_latency = tier_value(LATENCY_TIER_ORDER, request.constraints.max_latency_tier)
            skill_latency = tier_value(LATENCY_TIER_ORDER, skill.manifest.model_constraints.max_latency_tier)
            if request_latency is not None and skill_latency is not None and skill_latency > request_latency:
                return "LATENCY_TIER_EXCEEDED"

        if skill.manifest.input_schema and isinstance(request.input, dict):
            try:
                validate_jsonschema(instance=request.input, schema=skill.manifest.input_schema)
            except JsonSchemaValidationError:
                return "INPUT_SCHEMA_MISMATCH"

        if skill.manifest.input_schema and isinstance(request.input, str):
            schema_type = skill.manifest.input_schema.get("type")
            if schema_type == "object":
                return "INPUT_SCHEMA_MISMATCH"

        return None

    def _feedback_summary(self, skill_id: str):
        if self.feedback_store is None:
            return None
        return self.feedback_store.summary_for(skill_id)

    def _resolve_deprecation(
        self,
        skill: SkillDefinition,
        team_scope: str | None,
        runtime_scope: str | None,
        reason_codes: list[str],
    ) -> tuple[SkillDefinition, list[str]]:
        if not skill.manifest.deprecated:
            return skill, reason_codes
        for fallback_id in skill.manifest.fallback_skill_ids:
            fallback = self.registry.get(fallback_id, team_scope=team_scope, runtime_scope=runtime_scope)
            if fallback and not fallback.manifest.deprecated:
                return fallback, reason_codes + ["SKILL_DEPRECATED", "FALLBACK_APPLIED"]
        return skill, reason_codes + ["FALLBACK_UNAVAILABLE"]

    def _build_prompt_payload(self, skill: SkillDefinition, request: SelectionRequest) -> dict[str, Any]:
        context = request.prompt_context()
        rendered = render_prompt(skill.prompt_template, context)
        return {
            "skill_id": skill.id,
            "version": skill.version,
            "layer": skill.layer.value,
            "scope": skill.scope,
            "prompt": rendered,
            "context": context,
        }

    @staticmethod
    def _summarize_rejections(rejections: dict[str, int]) -> list[str]:
        if not rejections:
            return ["NO_MATCH"]
        reasons = ["NO_MATCH"]
        reasons.extend(
            reason
            for reason, _ in sorted(rejections.items(), key=lambda item: item[1], reverse=True)[:3]
        )
        return reasons
