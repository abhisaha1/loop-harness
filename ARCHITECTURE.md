# Architecture
## Components
React/Vite + React Flow UI → Hono API/SSE → graph interpreter and durable scheduler → agent adapters (OpenCode, Codex, mock) → SQLite and filesystem. MCP exposes scoped harness tools. Use Zod, Drizzle, Graphology, Croner, Pino and Vitest where useful; verify exact licenses and ARM64 support before adopting.
## Persistence
SQLite WAL stores workflows, immutable graph versions, jobs, edges, runs, leases, events, learning records, artifact metadata and mutation proposals. Filesystem stores immutable artifacts by ID. SQLite is authoritative; Markdown notes are rendered/exported from records or stored as artifacts, not competing sources of truth. Use transactions, foreign keys and workflow-scoped queries.
## Execution
Each workflow owns schedule, objective, policy and graph. Pin version per iteration. Explicit loop boundary, conditional edges and defined joins. Manual job runs use explicit input or selected handoff and do not cascade by default. Scheduler uses durable leases, bounded concurrency and backoff. Recover expired leases; ambiguous external side effects require reconciliation rather than blind replay.
## Context
Assemble objective, job instructions, selected upstream handoff, relevant learnings and artifact references. Default initial target 4K tokens; reserve space for tool results/output. Retrieve via SQLite FTS5 with scope and limits. Never inject entire history. Consolidate learning records periodically while preserving provenance. Fresh sessions per job; external agent adapters may not expose hard context caps, so report limitations and enforce available limits.
## Evolution
Agents submit structured graph patches through MCP. Validate permissions, references, reachability, explicit loops, joins and budgets. Apply permitted patches atomically between iterations using expected version checks. Preserve rationale and diffs; rollback creates a new version. Sensitive actions and permission expansion require human approval; agents cannot weaken policy.
## Providers
Adapter interface supports run, cancel, events and usage where available. OpenCode and Codex subscription are primary; OpenRouter free models optional. Mock adapter enables deterministic tests. No paid fallback by default. Pause on exhausted quota. Validate headless ARM64 and subscription auth in POC.
## UI
Workflow list, node canvas, job inspector, live logs, handoffs, learnings, artifacts, version diffs and cost/usage. Show unknown usage as unknown, not zero.
