# Raspberry Pi 5 deployment requirements
Primary target: Linux ARM64 on Raspberry Pi 5, 64-bit Debian/Raspberry Pi OS. Use existing SSD/NVMe storage and Docker Compose with persistent volumes. No mandatory external database, queue or hosted service.
## Resource budget
Default one agent process at a time; provisional idle harness RAM target under 200 MB excluding agent processes. Benchmark on actual Pi before claiming compliance. Prebuild static UI; avoid busy polling; bound logs, artifacts, subprocess CPU/RAM and runtime. Remote inference by default; local inference optional, not required.
## Security and operations
Run non-root where practical, no Docker socket mount, restrict workspace paths, isolate credentials, authenticate UI/API/MCP, bind locally by default. Do not expose unauthenticated services to the internet. Use explicit secret mounts or supported credential storage. Never commit tokens. Back up SQLite using a consistent backup method plus artifact directory; test restore. Handle SIGTERM and restart recovery.
## Validation checklist
Native ARM64 install/build; SQLite native binding; Codex/OpenCode headless auth and execution; quota pause; restart recovery; memory and CPU measurements; disk retention; backup/restore. No additional paid service required. Electricity and existing subscriptions still have costs.
