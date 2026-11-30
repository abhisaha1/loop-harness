# MVP architecture
React/Vite + React Flow single workspace → Hono API/SSE → SQLite-backed scheduler and sequential graph interpreter → Codex/OpenCode/mock adapters. SQLite WAL is authoritative; local filesystem stores artifacts. No external queue or database.
## Execution
Independent workflows; one global agent slot, round-robin eligible workflows, bounded job timeout and backoff. Explicit iteration boundary; sequential jobs with conditional continue/stop. Manual job runs do not cascade. Persist leases, run state and action intent/outcome. On ambiguous external side effects, block for reconciliation rather than replay. Parallel branches and joins deferred.
## Context
Fresh session per job; initial 4K token target including objective, instructions, compact handoff and scoped FTS5 learning retrieval. Bound tool outputs, logs and artifacts; use references. Retain recent learning and cap retrieval; automated consolidation deferred. Report actual/estimated/unknown usage distinctly.
## Evolution
Agent submits scoped graph patch. Validate references, reachability, policy and limits; create immutable candidate. Run candidate in isolated temporary state with mock or read-only tools, no external writes. Compare against baseline using fixed workflow metric and regression checks. Promote only if measurable improvement and no regression, at iteration boundary with expected version check. Otherwise reject and record rationale. Rollback creates new active version. Stop after configurable iteration cap or stagnation; default three consecutive non-improving iterations. Human confirmation for sensitive actions; no permission expansion by agents.
## Providers
Prove subscription auth and headless ARM64 early. Mock for deterministic tests; no paid fallback. Pause on quota exhaustion. Remote inference by default.
## UI
One workflow list/canvas with objective, metric, status, run/pause, job inspector, logs, handoffs and simple candidate/rollback controls. Rich dashboards deferred.

## AI creation and durable timers
Reuse provider adapter for goal-to-structured-JSON planning; validate with shared schema and persist editable draft without dispatch. Preserve original goal. User explicitly activates. Typed nodes: agent, timer, condition (validated predicate), allowlisted deterministic action. Persist next_run_at and resume_at in SQLite; waiting releases agent slot. Manual, continuous, interval, daily timezone-aware and cron schedules; prevent overlap, coalesce missed occurrences after downtime. Do not duplicate cadence with both schedule and loop delay.
