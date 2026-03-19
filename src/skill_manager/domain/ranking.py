from __future__ import annotations

import math
import re
from collections import Counter
from typing import Iterable

from .models import FeedbackSummary, SkillDefinition


TOKEN_PATTERN = re.compile(r"[a-z0-9_]+")
COST_TIER_ORDER = {"xs": 0, "low": 1, "medium": 2, "high": 3, "xl": 4}
LATENCY_TIER_ORDER = {"fast": 0, "balanced": 1, "slow": 2}


def tokenize(text: str) -> list[str]:
    return TOKEN_PATTERN.findall(text.lower())


def cosine_similarity(left: Counter[str], right: Counter[str]) -> float:
    if not left or not right:
        return 0.0
    numerator = sum(left[token] * right[token] for token in set(left) & set(right))
    left_norm = math.sqrt(sum(value * value for value in left.values()))
    right_norm = math.sqrt(sum(value * value for value in right.values()))
    if not left_norm or not right_norm:
        return 0.0
    return numerator / (left_norm * right_norm)


def text_features(skill: SkillDefinition) -> Counter[str]:
    parts = [
        skill.manifest.description,
        " ".join(skill.manifest.intent_tags),
        " ".join(skill.manifest.trigger_examples),
        " ".join(example.input for example in skill.examples),
    ]
    return Counter(tokenize(" ".join(parts)))


def intent_overlap_score(query_tokens: set[str], skill: SkillDefinition) -> float:
    intent_tags = set(skill.manifest.intent_tags)
    if not intent_tags:
        return 0.0
    matches = len(query_tokens & intent_tags)
    return matches / max(len(intent_tags), 1)


def trigger_similarity_score(query_counter: Counter[str], skill: SkillDefinition) -> float:
    similarities = [
        cosine_similarity(query_counter, Counter(tokenize(example)))
        for example in skill.manifest.trigger_examples
    ]
    return max(similarities, default=0.0)


def layer_bonus(skill: SkillDefinition) -> float:
    bonuses = {
        "global": 0.0,
        "team": 0.04,
        "runtime": 0.08,
    }
    return bonuses[skill.layer.value]


def feedback_bonus(summary: FeedbackSummary | None, min_samples: int) -> float:
    if not summary or summary.total_events < min_samples:
        return 0.0
    accepted = summary.accepted_ratio
    success = summary.execution_success_ratio
    human = (summary.average_human_score or 0.0) / 5.0
    return max(min((accepted * 0.5) + (success * 0.3) + (human * 0.2), 1.0), 0.0) * 0.12


def tier_value(order: dict[str, int], value: str | None) -> int | None:
    if value is None:
        return None
    return order.get(value.lower())


class HybridRanker:
    def __init__(self, feedback_min_samples: int = 5):
        self.feedback_min_samples = feedback_min_samples

    def score(
        self,
        query: str,
        skill: SkillDefinition,
        feedback: FeedbackSummary | None = None,
    ) -> tuple[float, list[str]]:
        query_counter = Counter(tokenize(query))
        query_tokens = set(query_counter)
        semantic_score = cosine_similarity(query_counter, text_features(skill))
        overlap = intent_overlap_score(query_tokens, skill)
        trigger = trigger_similarity_score(query_counter, skill)
        feedback_score = feedback_bonus(feedback, self.feedback_min_samples)

        total = (
            semantic_score * 0.62
            + overlap * 0.14
            + trigger * 0.12
            + layer_bonus(skill)
            + feedback_score
        )
        reasons = [
            "SEMANTIC_MATCH",
            "INTENT_TAG_OVERLAP" if overlap else "INTENT_TAGS_UNUSED",
            "TRIGGER_EXAMPLE_MATCH" if trigger else "TRIGGER_EXAMPLES_UNUSED",
        ]
        if feedback_score:
            reasons.append("FEEDBACK_CONFIRMED")
        return min(total, 1.0), reasons

    def rerank(
        self,
        query: str,
        skills: Iterable[SkillDefinition],
        feedback_lookup,
    ) -> list[tuple[SkillDefinition, float, list[str]]]:
        ranked = []
        for skill in skills:
            score, reasons = self.score(query=query, skill=skill, feedback=feedback_lookup(skill.id))
            ranked.append((skill, score, reasons))
        return sorted(ranked, key=lambda item: item[1], reverse=True)
