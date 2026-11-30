# Loop Harness

**A local-first visual workspace for building, running and inspecting AI workflows.**

Turn a goal into connected jobs, edit the workflow on a canvas, save versioned drafts and inspect execution history. Loop Harness is designed for self-hosting on a Raspberry Pi 5 or a Linux computer, without mandatory additional API or hosting fees.

> **MVP in development.** Build and activate a workflow to run it manually or on a schedule. Automatic graph evolution is still in development.

## What works today

| Capability                                   | Status                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------- |
| Visual workflow canvas and job configuration | Agents, actions, conditions, and timers                                |
| Skill library                                | Browse a public GitHub repository and install its `SKILL.md` files     |
| Workflow drafts and version history          | Persisted in SQLite                                                    |
| Mock preview execution                       | Available                                                              |
| Run history and step events                  | Persisted across restarts                                              |
| Letterpad Newsroom story metadata            | Optional, read-only                                                    |
| Authenticated browser UI and HTTP API        | Available                                                              |
| Docker deployment                            | AMD64 and ARM64 CI-tested                                              |
| AI-generated editable drafts                 | OpenCode free model by default; Codex can be selected by configuration |
| Saved workflow execution                     | Manual, daily, interval, and bounded continuous runs                   |
| Google reporting and Newsroom actions        | Optional connectors                                                    |
| Automatic graph evolution                    | In development                                                         |

## Quick start

### Docker (recommended)

Install Docker Engine and Docker Compose, then run:

```sh
git clone https://github.com/abhisaha1/loop-harness.git
cd loop-harness
mkdir -p secrets
chmod 700 secrets
openssl rand -hex 32 > secrets/loop_auth_token
chmod 600 secrets/loop_auth_token
openssl rand -hex 32 > secrets/loop_executor_token
chmod 600 secrets/loop_executor_token
cp .env.executor.example .env.executor
chmod 600 .env.executor
docker compose up -d --build
docker compose ps
```

Open http://127.0.0.1:3000 and sign in with the token in
`secrets/loop_auth_token`. The port is bound to host loopback by default.
Workflow versions and run history survive restarts in a named Docker volume.
For remote access, use an SSH tunnel or a trusted authenticated HTTPS proxy.
See [deployment instructions](docs/DEPLOYMENT.md) for security and backups and the [workflow runtime guide](docs/DEPLOYMENT.md#workflow-runtime) for optional connectors and Hermes read access.

### Local development

Use Node.js 22 and pnpm 10.12.1:

```sh
corepack enable
pnpm install --no-frozen-lockfile
pnpm dev
```

Open the URL printed by Vite. The development server proxies API requests
to the backend on port 3000. Use the development setup only on a trusted
local machine.

```sh
pnpm test
pnpm lint
pnpm format:check
pnpm build
```

## AI-assisted draft creation and execution

The Docker deployment calls OpenCode's OpenAI-compatible inference API for
draft planning and agent steps, using `kimi-k2.6` by default. Put
`OPENCODE_API_KEY=...` in the host `.env` file; Compose passes only that key to
the container. Keep `.env` private and out of version control. Override
`LOOP_OPENCODE_BASE_URL` only when using another compatible endpoint. Choose
and save models in **AI model settings**; the selection persists in SQLite and
applies immediately without a container rebuild. Refresh the model catalog to
see non-deprecated chat models available to the configured key. Catalog lookup
does not run inference. Chat requests may spend credits; free chat models may
not be available through this API unless the account has an OpenCode Go plan.
Set `LOOP_AI_PROVIDER=codex` to use Codex for both planning and execution, or
override `LOOP_PLANNER`, `LOOP_EXEC_PROVIDER`, and `LOOP_OPENCODE_BASE_URL` in
the Compose environment. The API provider makes no automatic model fallback.
The goal planner receives no executor tools. Only saved Agent steps with
selected permissions receive tools. Workflow actions remain explicit,
separately configured steps.
Generate an editable draft in the New workflow dialog, review it, and save it
before running.

Agent steps receive bounded summaries and artifact contents from earlier steps
in the same run, plus relevant learnings saved for that workflow. Set the
optional **Save agent output as artifact** field to retain an Agent response;
use a `.json` filename when its instructions request valid JSON. The artifact is
available in run history and the workflow’s Artifacts view.

## Skills

Open **Skills** in the sidebar and enter a public GitHub repository URL to browse its `SKILL.md` files. Install a skill, select an **Agent** step, and choose it under **Installed skill**. The skill instructions are loaded into the agent prompt at run time. Installed skill files persist under `$LOOP_SKILLS_DIR` (by default, beside the workflow database). A skill provides instructions; it does not grant tools or permissions. Select capabilities on each Agent step to grant browser access or the isolated script workspace. The initial installer imports only `SKILL.md`, not referenced support files or executable scripts.

This repository includes a Loop-aware browser skill at `skills/loop-harness-browser/SKILL.md`. Install it from the public repository when you want browser guidance that matches Loop Harness's per-step browser permission.

## Executor capabilities and secrets

The OpenCode tool-call adapter exposes only the capabilities selected on an
Agent step. `Interactive browser` attaches to the configured Chrome CDP port
and pins a separate tab. `Scripts and workspace` uses a separate container
with per-workflow filesystem permissions, no Loop database or Docker socket,
bounded CPU, memory, process count, output, workspace size and command time.
It supports Node/npm, Python/venv/pip, Git, curl, wget and shell scripts; it
cannot install OS packages or access other workflow workspaces.

Add optional keys to the private `.env.executor` file as
`LOOP_EXECUTOR_SECRET_NAME=value`. The canvas lists secret names only; select
the ones a script step needs. The value is not sent in the model prompt, and
the worker removes exact secret values from command output. Agent-controlled
scripts can still use or transmit any selected key, so grant only keys intended
for that workflow. New or rotated values require recreating the harness
container. Never commit `.env.executor` or `secrets/`.

## Try a workflow

1. Open the canvas and create an empty draft, or edit the existing example.
2. Add mock agent jobs such as Research, Synthesize and Evaluate.
3. Connect the jobs and edit their instructions.
4. Save the draft and run a preview.
5. Inspect the run and its step events in the execution inspector.

Preview execution uses mock agents. It does not research the web, invoke a
real model or publish content.

### Letterpad Newsroom

Loop Harness can optionally display story status, draft IDs and public URLs
from a mounted read-only Newsroom SQLite ledger. This is independent of mock
workflow runs; it does not trigger Newsroom or publish articles.
See [Letterpad observability](docs/LETTERPAD-OBSERVABILITY.md).

## Architecture

```mermaid
flowchart TD
    UI[React Flow workspace] --> API[Hono HTTP API]
    API --> V[Workflow versions]
    API --> P[Mock preview executor]
    API --> R[Workflow runtime]
    R -->|granted tools only| O[OpenCode tool-call adapter]
    O --> B[Hermes shared browser]
    O --> X[Isolated script worker]
    P --> H[Run history and events]
    V --> DB[(SQLite)]
    H --> DB
    API --> N[Read-only Newsroom adapter]
    N --> L[(Newsroom ledger)]
```

The design targets bounded context, fresh agent sessions, compact handoffs,
filesystem artifacts and validated, reversible graph evolution. Codex and
OpenCode adapters exist, but real end-to-end execution is not yet a supported
MVP workflow. Existing subscriptions and hardware may incur costs.

## Deployment and project status

Docker CI verifies AMD64 and ARM64 builds and restart persistence. Physical
Raspberry Pi 5 resource measurements and real provider execution still need
on-device validation.

- [Architecture](ARCHITECTURE.md)
- [Execution contract](docs/EXECUTION.md)
- [Deployment and security](docs/DEPLOYMENT.md)
- [Roadmap](ROADMAP.md)
- [Contributor and agent guidance](AGENTS.md)
- [Open issues](https://github.com/abhisaha1/loop-harness/issues)
