# Skill Manager

Python skill routing engine for agent runtimes. It loads versioned skills from a file registry,
filters them against runtime constraints, ranks candidates, emits execution plans, and records
feedback for later reranking.

## Highlights

- Layered package structure: `domain`, `application`, `infrastructure`, `interfaces`
- File-based skill registry with layered resolution
- Deterministic filtering and hybrid ranking
- FastAPI interface and LangGraph adapter
- SQLite feedback store
- Eval runner for regression checks

## Quick start

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -e ".[dev]"
pytest
uvicorn skill_manager.api:app --reload
```

See [docs/architecture.md](/Users/codingleo/Code/SkillManager/docs/architecture.md) for the package layout and dependency rules.
See [docs/agent-harness-spike.md](/Users/codingleo/Code/SkillManager/docs/agent-harness-spike.md) for the proposed harness exploration boundary.
