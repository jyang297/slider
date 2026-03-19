from __future__ import annotations


def test_seed_eval_accuracy(service) -> None:
    result = service.evaluate()
    assert result.total_cases >= 12
    assert result.top1_accuracy >= 0.8
