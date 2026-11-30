# MVP roadmap
Goal: prove a self-improving three-job loop on Raspberry Pi 5, not a general automation platform.
## Active implementation sequence
1. #4: prove provider authentication/headless ARM64 execution early (minimal setup from #1).
2. #1–3: minimal workspace, SQLite and contracts.
3. #5–6: durable fair scheduler and standalone job execution.
4. #7–9: sequential graph, explicit loop, stop/pause/recovery.
5. #10–13: bounded context, scoped learning, handoffs and artifacts.
6. #15–19: narrow MCP tools, candidate evaluation, mutation validation, versioning and safeguards.
7. #21–22: one minimal canvas with run controls, logs and inspector.
8. #25–26: Pi deployment and end-to-end acceptance.
## Deferred
#14 automated memory consolidation (use bounded retrieval and retention now); #20 dedicated dashboard; #23 separate explorer; #24 rich version comparison. Keep these open as post-MVP backlog. No separate approval inbox, import/export, templates, parallel branches, mobile-specific editor or backup UI.
## Release gate
Real Codex run on Pi; OpenCode adapter verified or explicitly blocked; three jobs loop, manual run isolated, fourth verification job proposed and tested in isolated dry-run, objectively better candidate promoted, inferior candidate rejected, rollback and restart demonstrated, bounded context and fair scheduling verified. No paid fallback. Measure resource usage rather than assume.

## AI creation and timers (MVP)
#3 shared draft/schedule/node schemas; #5 durable scheduling; #7 timer and typed nodes; #21 goal-to-draft generation and canvas review; #26 test generation, manual activation and timer recovery. No additional services or separate screens.
