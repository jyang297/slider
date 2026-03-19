from __future__ import annotations

import json
from pathlib import Path
from typing import Iterable

import yaml
from packaging.version import Version

from ...domain.errors import ManifestValidationError, RegistryError
from ...domain.models import EvalCase, Layer, SkillDefinition, SkillExample, SkillManifest


class FileSkillRegistry:
    def __init__(self, root: str | Path):
        self.root = Path(root)
        self._definitions: list[SkillDefinition] = []
        self.reload()

    def reload(self) -> None:
        if not self.root.exists():
            raise RegistryError(f"registry root does not exist: {self.root}")
        definitions = [self._load_skill(path) for path in sorted(self.root.rglob("skill.yaml"))]
        self._validate_conflicts(definitions)
        self._validate_fallbacks(definitions)
        self._definitions = definitions

    def list_all(self) -> list[SkillDefinition]:
        return list(self._definitions)

    def visible_skills(self, team_scope: str | None, runtime_scope: str | None) -> list[SkillDefinition]:
        visible = []
        for definition in self._definitions:
            if definition.layer == Layer.GLOBAL:
                visible.append(definition)
                continue
            if definition.layer == Layer.TEAM and team_scope and definition.scope == team_scope:
                visible.append(definition)
                continue
            if definition.layer == Layer.RUNTIME and runtime_scope and definition.scope == runtime_scope:
                visible.append(definition)
        return visible

    def resolve_for(self, team_scope: str | None, runtime_scope: str | None) -> list[SkillDefinition]:
        visible = self.visible_skills(team_scope=team_scope, runtime_scope=runtime_scope)
        grouped: dict[str, list[SkillDefinition]] = {}
        for definition in visible:
            grouped.setdefault(definition.id, []).append(definition)
        resolved = []
        for skill_id, candidates in grouped.items():
            resolved.append(self._resolve_highest_precedence(skill_id, candidates))
        return resolved

    def get(self, skill_id: str, team_scope: str | None, runtime_scope: str | None) -> SkillDefinition | None:
        resolved = {definition.id: definition for definition in self.resolve_for(team_scope, runtime_scope)}
        return resolved.get(skill_id)

    def _load_skill(self, manifest_path: Path) -> SkillDefinition:
        with manifest_path.open("r", encoding="utf-8") as handle:
            raw_manifest = yaml.safe_load(handle) or {}
        try:
            manifest = SkillManifest.model_validate(raw_manifest)
        except Exception as exc:
            raise ManifestValidationError(f"{manifest_path}: {exc}") from exc

        path_layer, scope = self._resolve_layer_scope(manifest_path)
        if manifest.layer != path_layer:
            raise ManifestValidationError(
                f"{manifest_path}: manifest layer {manifest.layer.value} does not match path layer {path_layer.value}"
            )

        prompt_template = manifest.prompt_template
        prompt_path = manifest_path.with_name("prompt.md")
        if prompt_path.exists():
            prompt_template = prompt_path.read_text(encoding="utf-8").strip()
        if not prompt_template:
            raise ManifestValidationError(f"{manifest_path}: prompt.md or prompt_template is required")

        examples = self._load_jsonl(manifest_path.with_name("examples.jsonl"), SkillExample)
        evals = self._load_jsonl(manifest_path.with_name("evals.jsonl"), EvalCase)

        return SkillDefinition(
            manifest=manifest,
            prompt_template=prompt_template,
            examples=examples,
            evals=evals,
            path=str(manifest_path.parent),
            scope=scope,
        )

    def _load_jsonl(self, path: Path, model: type[SkillExample] | type[EvalCase]) -> list:
        if not path.exists():
            raise ManifestValidationError(f"{path}: file is required")
        items = []
        for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            if not line.strip():
                continue
            try:
                payload = json.loads(line)
                items.append(model.model_validate(payload))
            except Exception as exc:
                raise ManifestValidationError(f"{path}:{line_number}: {exc}") from exc
        return items

    def _resolve_layer_scope(self, manifest_path: Path) -> tuple[Layer, str]:
        relative = manifest_path.relative_to(self.root)
        parts = relative.parts[:-1]
        if len(parts) < 2:
            raise RegistryError(f"{manifest_path}: expected <layer>/.../<skill>/skill.yaml layout")
        layer_dir = parts[0].lower()
        if layer_dir == "app":
            layer = Layer.TEAM
        else:
            try:
                layer = Layer(layer_dir)
            except ValueError as exc:
                raise RegistryError(f"{manifest_path}: invalid layer folder {layer_dir}") from exc

        if layer == Layer.GLOBAL:
            scope = "global"
        elif len(parts) < 3:
            raise RegistryError(f"{manifest_path}: expected scoped path for {layer.value} layer")
        else:
            scope = "/".join(parts[1:-1])
        return layer, scope

    def _validate_conflicts(self, definitions: Iterable[SkillDefinition]) -> None:
        seen: dict[tuple[str, Layer, str, str], SkillDefinition] = {}
        for definition in definitions:
            key = (
                definition.id,
                definition.layer,
                definition.scope,
                definition.version,
            )
            if key in seen:
                raise ManifestValidationError(
                    f"duplicate skill version for {definition.id} in {definition.layer.value}/{definition.scope}"
                )
            seen[key] = definition

    def _validate_fallbacks(self, definitions: Iterable[SkillDefinition]) -> None:
        skill_ids = {definition.id for definition in definitions}
        for definition in definitions:
            for fallback_id in definition.manifest.fallback_skill_ids:
                if fallback_id not in skill_ids:
                    raise ManifestValidationError(
                        f"{definition.path}: fallback skill {fallback_id} is not present in registry"
                    )

    def _resolve_highest_precedence(
        self, skill_id: str, candidates: list[SkillDefinition]
    ) -> SkillDefinition:
        if not candidates:
            raise RegistryError(f"no candidates for {skill_id}")
        sorted_candidates = sorted(
            candidates,
            key=lambda item: (
                self._layer_rank(item.layer),
                Version(item.version),
                item.manifest.priority,
            ),
            reverse=True,
        )
        return sorted_candidates[0]

    @staticmethod
    def _layer_rank(layer: Layer) -> int:
        order = {
            Layer.GLOBAL: 0,
            Layer.TEAM: 1,
            Layer.RUNTIME: 2,
        }
        return order[layer]
