# Architecture

The package uses a layered structure so routing rules, orchestration, and external integrations can evolve independently.

## Package layout

```text
src/skill_manager/
  domain/          # Pure business models and deterministic domain logic
  application/     # Use-case orchestration and ports
  infrastructure/  # File registry, SQLite feedback store
  interfaces/      # HTTP transport and runtime adapters
  api.py           # Stable app entrypoint
```

## Responsibilities

- `domain`
  - Pydantic entities and enums
  - Prompt rendering
  - Hybrid ranking heuristics
  - Domain errors
- `application`
  - Routing workflow
  - Evaluation workflow
  - Service façade
  - Protocol-style ports for registry and feedback backends
- `infrastructure`
  - `FileSkillRegistry`
  - `SQLiteFeedbackStore`
- `bootstrap`
  - Composition root that wires application ports to infrastructure implementations
- `interfaces`
  - FastAPI endpoints
  - Runtime-specific adapters such as LangGraph

## Dependency direction

- `domain` depends on nothing in the project
- `application` depends only on `domain` and abstract ports
- `infrastructure` depends on `domain`
- `interfaces` depends on `application`, `domain`, and selected infrastructure wiring

This keeps business rules insulated from HTTP, storage, and framework-specific integrations.
