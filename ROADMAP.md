# Roadmap
Issues are the source of truth for implementation tasks.
1. Foundation: #1–#4 (monorepo, persistence, contracts, adapters).
2. Execution: #5–#9 (scheduler, manual runs, graph interpreter, loops, lifecycle).
3. Context and memory: #10–#14 (bounded context, memory, handoffs, artifacts, consolidation).
4. Evolution: #15–#19 (MCP, mutations, versions, validation, safeguards).
5. UI and deployment: #20–#26 (dashboard, editor, inspector, explorers, Docker, demo).
## First technical milestone
Prioritize a deterministic three-job mock loop, then test Codex/OpenCode authentication on ARM64. Demonstrate compact handoffs, standalone execution, bounded context over repeated iterations, autonomous insertion of a verification job, version rollback and restart recovery. Build the full UI after core contracts stabilize.
## Open decisions
Exact dependency versions, adapter context enforcement, provider quota visibility, join semantics details and measured Pi resource limits require validation. No paid API fallback or new infrastructure without explicit approval.
