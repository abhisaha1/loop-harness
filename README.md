# Loop Harness

A local-first, self-evolving AI workflow harness for Raspberry Pi 5.
Create independent workflows from connected jobs; run jobs individually or continuously; inspect outputs, notes, learnings and artifacts. Agents can modify their workflow through validated, reversible changes.

## Status

MVP under active development. Workflow drafts and version history are persisted; the full agent runtime and integrations are still being connected. The Docker deployment supports a local authenticated UI and API, but the complete autonomous loop is not yet available.

## Run locally with Docker

Install Docker Engine and Docker Compose, then run:

```sh
mkdir -p secrets
chmod 700 secrets
openssl rand -hex 32 > secrets/loop_auth_token
chmod 600 secrets/loop_auth_token
docker compose up -d --build
```

Open `http://127.0.0.1:3000` and sign in using the token in
`secrets/loop_auth_token`. Data survives restarts in a named Docker volume.
The port is bound to the host's loopback interface by default.
See [deployment instructions](docs/DEPLOYMENT.md) for security, SSH access,
API authentication, backups and recovery.

## Design

- React Flow visual editor and execution inspector
- TypeScript/Hono backend, SQLite persistence and filesystem artifacts
- OpenCode and Codex adapters, with optional free OpenRouter models
- Bounded context, fresh sessions and compact handoffs
- Versioned autonomous graph evolution
- No mandatory additional API or hosting fees; existing subscriptions and hardware are not free.

## Start here

Read [AGENTS.md](AGENTS.md), [architecture](ARCHITECTURE.md),
[execution contract](docs/EXECUTION.md), [deployment constraints](docs/DEPLOYMENT.md),
and [roadmap](ROADMAP.md).

Track work in [GitHub issues](https://github.com/abhisaha1/loop-harness/issues).
