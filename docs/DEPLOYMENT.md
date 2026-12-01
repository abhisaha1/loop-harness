# Self-hosted Docker deployment (issue #25)

Primary target: Linux ARM64 on Raspberry Pi 5 (64-bit Debian/Raspberry Pi OS), or Linux AMD64.
Docker Compose and the existing SQLite database are sufficient; no paid services are required.

## First start

Install Docker Engine and its Compose plugin. Clone this repository, then run:

```sh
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

Open `http://127.0.0.1:3000` on the host. Compose publishes the port **only to
host loopback**, not to the public internet or LAN. For remote administration,
use an SSH tunnel (`ssh -L 3000:127.0.0.1:3000 pi-host`) or a trusted
authenticated reverse proxy with HTTPS. Do not publicly expose the port.

The browser redirects to `/login` on first visit. Enter the generated token
stored in `secrets/loop_auth_token`. The server sets a signed, HTTP-only,
SameSite=Strict cookie that expires after 24 hours; the browser never receives
the underlying token as a JavaScript value.

API clients and agent integrations authenticate using a bearer token:

```sh
curl -H "Authorization: Bearer $(cat secrets/loop_auth_token)" http://127.0.0.1:3000/api/workflows
```

Send tokens only over local loopback or an encrypted authenticated tunnel;
never embed them in an agent prompt, workflow, URL parameter, committed file
or browser-visible JavaScript. MCP transport exposure is not implemented by
this issue; the auth contract applies when an MCP HTTP route is added.
Rotate tokens by replacing the secret file and recreating the container.
Existing browser sessions become invalid after rotation.

## Persistent storage and restart

The named `harness-data` volume stores `/data/loop.sqlite` and
`/data/artifacts`. SQLite WAL sidecars remain on the same volume. Use
`docker compose restart` or `docker compose up -d` to restart without
losing state. **Never** use `docker compose down -v` unless intending to
delete all stored state.

The app currently persists workflow versions, preview run history and step events. Additional scheduler,
action-ledger and artifact stores must be wired to the same volume when
they are attached to the runtime.

## Backups and recovery

Quiesce writes before copying SQLite: stop the service with
`docker compose stop`, then back up the entire named volume including
SQLite, its WAL/SHM sidecars and artifacts. Restore into an empty volume
before starting the service; preserve ownership and permissions.
Test a restore on a separate deployment. For live backups, use SQLite's
consistent `VACUUM INTO` or backup API rather than copying the active DB.

## Operational notes

The application runs as a non-root account with no Docker socket access,
a 1 GiB memory ceiling and a health check. A brief root bootstrap reads the
mode-0600 host secret, writes a root-owned, app-group-readable runtime copy,
and drops privileges. Only CHOWN, DAC_OVERRIDE, SETUID, SETGID and KILL are
available. The init process uses KILL to forward shutdown signals to the non-root worker.
The health endpoint is intentionally unauthenticated so Docker can probe
the service; it contains no private data. Production startup fails without
a token at least 32 characters long. Do not supply provider secrets in image
layers.

### OpenCode AI provider and workflow executors

The image includes OpenCode. By default, `LOOP_AI_PROVIDER=opencode` enables
OpenCode for both goal-to-draft planning and agent steps, using
`LOOP_OPENCODE_MODEL=opencode/big-pickle`. OpenCode free models may change
availability. Put `OPENCODE_API_KEY` in the host `.env` file; Compose passes
that one variable into the container. Keep `.env` private and out of version
control. OpenCode session state uses the container's temporary `/tmp` area;
the API key is supplied at startup and is not copied into persistent storage.
`LOOP_AI_PROVIDER=codex` selects Codex for both roles;
`LOOP_PLANNER` and `LOOP_EXEC_PROVIDER` can independently override it. Set a
role variable to `disabled` to turn that role off. `LOOP_OPENCODE_MODEL` can
select a different provider/model ID. No paid fallback is configured. Goal
planning runs without tools. During a workflow run, an OpenCode agent receives
native function tools only for capabilities selected on that Agent step.
Browser access attaches to `LOOP_AGENT_BROWSER_CDP` and pins a separate tab.
The Pi host overlay sets this to port 45609, the existing Hermes browser
tunnel; set the environment variable to a different CDP port when needed.

Script execution runs in a second container with its own persistent workspace
volume. It has no Loop database, artifacts, host filesystem or Docker socket.
The worker bounds memory, CPU, process count, output, workspace size and command
duration; runs each workflow as a distinct unprivileged user; and allows only
Node/npm, Python/venv/pip, Git, curl, wget and shell commands. Network access is
available for package installs and APIs. It cannot install OS packages.

Optional step secrets go in `.env.executor` as
`LOOP_EXECUTOR_SECRET_NAME=value`. The UI shows names, never values. Select
only the secrets an Agent step needs. The worker passes those values to its
script process and redacts exact matches from output. Code controlled by an
agent can still use or transmit selected secrets; this is part of granting that
step script access. Recreate the harness container after changing the file.
The worker API token is stored in `secrets/loop_executor_token`, mounted as a
Docker secret, and is not included in script process environments.

## Validation

CI runs unit tests and Docker Compose smoke tests on x64 and ARM64. The
Compose test creates a workflow, runs a mock preview and checks workflow and run history persistence after a restart.
**On-device Pi 5 startup/restart and measured memory/CPU usage** are still
required before claiming hardware certification.

## Workflow runtime

The deployed API and canvas can save drafts, activate a saved version, run it
manually, and pause or resume dispatch. Choose a daily time and IANA time zone,
an interval, continuous mode, or manual execution in the editor. The canvas
shows run receipts and links to step artifacts. Start with one Loop Harness
instance per SQLite database. Interrupted running steps are blocked on
restart. Waiting timer steps resume from their saved cursor.

### Optional Google and Newsroom actions

To use Google reports, store read-only OAuth credentials in
`$LOOP_GOOGLE_CREDENTIALS/{search-console,adsense}/{token,client}.json`.
Use Google's installed-client JSON format and exact `webmasters.readonly`
and `adsense.readonly` grants. Set `LOOP_ADSENSE_ACCOUNT` to the
publisher resource `accounts/pub-…`. Start the optional connector overlay:

```sh
docker compose -f compose.yaml -f compose.google.yaml up -d --build
```

Create and connect **Google reports**, **Search opportunity**, and optionally
**Run Newsroom** actions as needed. Enter the reporting domain on the Google
step and select that step as the source on Search opportunity. Google reports
can stop the workflow when data is incomplete. Search opportunity saves a
brief when a page and query meet the thresholds you set. Configure the
workflow's cadence in the editor and explicitly activate the saved graph.
The app creates no workflows or schedules on installation.

For the Newsroom action, install a pinned [Letterpad Newsroom worker](https://github.com/connectors/newsroom)
revision with Node 24 dependencies in `LOOP_LETTERPAD_NEWSROOM_DIR`.
Provide its private environment file at `LOOP_LETTERPAD_NEWSROOM_ENV_FILE`
and persistent ledger directory at `LOOP_LETTERPAD_NEWSROOM_STATE`. The
container's `loop` user needs read access to the worker directory and write
access to the ledger directory and SQLite sidecars. Keep the same ledger at
cutover to retain duplicate checks, the cap, and remote-draft recovery.
The worker selects and reviews stories from its own configured sources.
Its OpenAI API charges can apply when a workflow dispatches the action.

Set `LOOP_LETTERPAD_NEWSROOM_MODE=draft` initially. This deployment setting
caps worker permissions. A workflow can request publishing only when the
deployment also allows `publish`.

```sh
docker compose -f compose.yaml -f compose.google.yaml -f compose.newsroom.yaml up -d --build
```

### Hermes read access

Generate a separate random token and mount it with
`-f compose.hermes-read.yaml`. Set `LOOP_HERMES_READ_TOKEN_FILE` to the
host's token file and `LOOP_HERMES_WORKFLOW_ID` to a saved workflow's ID.
Hermes can read that workflow's run receipts, artifacts, and schedule status
using its bearer token. The token grants no login or dispatch permissions.

## Optional workflow evolution

Automatic evolution starts disabled. Open **Evolution** below the workflow canvas,
select **Automatic evolution**, and choose **Enable and run**. Settings are saved per workflow.
The optional judge model defaults to the current OpenCode model. Existing deployments
can continue to use the following environment settings as defaults for one workflow.

- `LOOP_EVOLUTION_WORKFLOW` is the workflow ID.
- `LOOP_EVOLUTION_FIXTURE` is the fixed representative input, up to 3,800 characters.
- `LOOP_EVOLUTION_RUBRIC` is the fixed grading rubric, up to 4,000 characters.
- `LOOP_EVOLUTION_JUDGE_MODEL` is the OpenCode model used for grading.

The configured OpenCode key is used for proposals and evaluations, which can incur
provider charges. This initial mode is limited to text-only OpenCode graphs that
use no skills, tool capabilities, selected secrets, or artifacts and do not run
continuously. After a successful run it checks the latest saved learning against that run’s
recorded step output and an isolated replay on the configured fixture. The history
identifies which source supports the learning. It skips learnings already evaluated
and proposes a change only when the check cites supporting evidence. The replay
also supplies the baseline output for comparison with the candidate. An experiment releases the agent slot within three
minutes. Both versions must pass the rubric and the candidate must improve by at
least five points. Promotions and rollbacks are saved together with their receipts
and shown in the workflow canvas.

**Recorded review** uses the latest successful run of the saved workflow version.
It compares saved inputs, outputs, and learning evidence without running the workflow
or granting tools to the reviewer. A suggestion can update an agent prompt, add a
text-only agent, or remove a redundant agent without removing a declared artifact.
The popup previews the affected steps and connections. **Yes, apply** saves and
activates a new version of the same workflow. **No, dismiss** records the decision
in History without changing the graph.

### Instance Settings

Open **Settings** from the workflow sidebar. Operator authentication is required. Prompt
edits apply to new requests. A waiting workflow resumes with the prompt revision it started
with. Keys provided by the deployment stay managed there.

To enable API keys and named script credentials saved through Settings, generate a dedicated
32-byte hex key with `openssl rand -hex 32`. Set `LOOP_SETTINGS_KEY` in the harness service’s
private environment file (`.env.executor` by default), or set `LOOP_SETTINGS_KEY_FILE` to an
absolute path to a mounted file containing that key. Keep the key with your deployment backups
so the instance can decrypt its saved credentials after a restore.

**Providers** supports named OpenAI-compatible connections. Add an exact origin such as
`http://model-host:11434` to the comma-separated `LOOP_PROVIDER_ALLOWED_ORIGINS` in the
Compose project’s `.env` and recreate the harness container. Use the address reachable from the
harness container. Then add the connection with a base URL such as
`http://model-host:11434/v1` and enter a model ID. If authentication is required, save its key
under **Credentials**. Test the saved connection and assign it to the desired roles.
The connection test requests the model catalog without generating a response. Existing
`LOOP_AI_PROVIDER`, `LOOP_EXEC_PROVIDER`, and `LOOP_PLANNER` settings remain the deployment
defaults until a connection is assigned to the corresponding role.

### MCP tools

Set `LOOP_MCP_ALLOWED_ORIGINS` in the Compose project’s `.env` to the exact origins Loop
Harness may contact, separated by commas. An origin is the scheme, host, and optional
port, for example `http://mcp-host:8080`. Use the address reachable from the harness
container and recreate the harness after changing the allowlist.

In **Settings → Integrations**, add the server’s Streamable HTTP endpoint, such as
`http://mcp-host:8080/mcp`. Use **Test connection and discover tools**, choose the
tools to make available, and save the connection. In an OpenCode Agent step, select
the corresponding capability in **Executor permissions** and save the workflow.
Disabling a connection revokes its tools for subsequent calls. Tool permissions
that change during rediscovery need to be enabled again.

Bearer tokens use Settings credential encryption described above. Run receipts show
which integration and tool executed. A local stdio server needs a Streamable HTTP
endpoint before it can be connected here.
