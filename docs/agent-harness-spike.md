# Agent Harness Spike

This document defines a narrow spike for exploring an "agent harness" layer on top of the current skill routing engine.

## Why a spike

The current project already selects skills, renders prompts, and emits execution plans for runtimes. What it does not model yet is the stateful lifecycle around those plans:

- long-lived sessions
- turn history
- approval and policy checks before tool use
- event capture across model and tool steps
- resumable execution state

Those concerns are adjacent to routing, but they should not be pushed into the router itself.

## Working definition

For this project, "agent harness" means the orchestration layer that sits between a runtime and the skill router and owns:

- session and turn lifecycle
- execution policy and approval hooks
- event history
- persistence for resumable state
- adapter contracts for feeding state back into runtimes

The harness is not the ranking engine and is not the skill registry.

## Current boundary

Today the codebase is split cleanly:

- `application.router.SkillRouter` selects and ranks skills
- `domain.models.ExecutionPlan` is the emitted routing artifact
- `interfaces.runtimes.langgraph.LangGraphRuntimeAdapter` converts runtime payloads into selection requests and injects the resulting plan
- `interfaces.http.api` exposes stateless selection, feedback, and evaluation endpoints

That separation should stay intact.

## Proposed harness boundary

Add a new application-level orchestration service that wraps selection without changing the router contract.

### New primitives

- `HarnessSession`
  - identifies a long-lived conversation or workflow instance
  - stores runtime name, layer scope, policy defaults, and durable metadata
- `HarnessTurn`
  - represents one user or system initiated step inside a session
  - stores input payload, selected plan, execution status, and final outcome
- `HarnessEvent`
  - append-only event record for notable transitions
  - examples: `turn_started`, `skill_selected`, `approval_required`, `tool_called`, `tool_succeeded`, `tool_failed`, `turn_completed`
- `ApprovalRequest`
  - describes a policy gate before a risky or privileged step
  - examples: external network call, filesystem write, high-cost model invocation
- `HarnessPolicy`
  - answers whether a step is allowed, denied, or requires approval

### New service

- `HarnessService`
  - creates sessions
  - starts turns
  - delegates skill selection to `SkillRouter`
  - records lifecycle events
  - returns a runtime-facing state bundle

## Integration path

The spike should follow this sequence:

1. keep `SkillRouter.select()` unchanged
2. introduce harness domain models in a separate module
3. add an in-memory harness store first
4. add a small application service to orchestrate session plus turn plus selection
5. extend the LangGraph adapter so it can read and write harness state without owning persistence logic

## Acceptance criteria

The spike is successful if it can demonstrate all of the following:

- create a session and start a turn
- call existing routing logic and attach the resulting `ExecutionPlan` to the turn
- emit at least a minimal event trail for that turn
- support a policy check that can mark a step as `allowed`, `denied`, or `approval_required`
- expose enough runtime state for a LangGraph-style adapter to resume work

## Non-goals

The spike should not attempt to solve everything at once.

- no replacement of the current ranking logic
- no new skill manifest format
- no full tool execution engine
- no streaming protocol design
- no migration of feedback storage into the harness layer

## Suggested next implementation slice

If we decide to continue after this spike, the first code slice should be:

1. `domain/harness_models.py`
2. `application/harness_service.py`
3. `infrastructure/harness/memory.py`
4. a focused test module for session and turn lifecycle

That path keeps the current router stable while letting us test whether the harness abstraction is actually useful.
