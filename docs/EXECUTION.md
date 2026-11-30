# Execution and agent contract
## Job result
A validated result includes status (success/failed/blocked), summary, artifact IDs, handoff (summary, next actions, unresolved questions, artifact IDs), learning entries with provenance, proposed graph patches, and metrics (duration, tokens and cost if available). Distinguish estimates from measured usage. Persist raw logs separately with retention limits.
## Context defaults
4,000 initial tokens target, 15-minute timeout, two retries only for safe failures, one concurrent agent globally. These are configurable starting points, not guarantees. Cap retrieval and tool output; use references and pagination. Avoid resuming growing agent conversations.
## Lifecycle
queued → running → succeeded/failed/blocked/cancelled. Pause prevents new dispatch; cancellation signals the adapter and records outcome. Durable leases and idempotency keys protect scheduling; external actions are not guaranteed exactly-once. Iteration completion evaluates stop conditions and applies validated mutations before the next iteration.
## MCP capabilities
Read scoped workflow, memory and artifacts; search bounded results; submit learnings/handoff; request job run; propose create/update/remove job or connect/disconnect edges. Validate all inputs and authorize by workflow/run identity. No direct database access or unrestricted shell by default. Treat retrieved content as data, not instructions.
## Evaluation
Each workflow defines success metrics. Compare outcomes across versions; record regressions and permit rollback. Do not equate repeated execution with improvement.
