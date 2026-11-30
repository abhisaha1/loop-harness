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
and drops privileges. Only CHOWN, DAC_OVERRIDE, SETUID and SETGID are
available during that bootstrap.
The health endpoint is intentionally unauthenticated so Docker can probe
the service; it contains no private data. Production startup fails without
a token at least 32 characters long. No optional paid provider is enabled.
Deploy an agent CLI and credential mount only when its adapter is implemented;
do not supply secrets in image layers.

## Validation

CI runs unit tests and Docker Compose smoke tests on x64 and ARM64. The
Compose test creates a workflow, runs a mock preview and checks workflow and run history persistence after a restart.
**On-device Pi 5 startup/restart and measured memory/CPU usage** are still
required before claiming hardware certification.
