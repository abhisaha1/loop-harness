#!/usr/bin/env bash
set -euo pipefail

smoke_dir=$(mktemp -d)
chmod 700 "$smoke_dir"
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" > "$smoke_dir/loop_auth_token"
chmod 600 "$smoke_dir/loop_auth_token"
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" > "$smoke_dir/loop_executor_token"
chmod 600 "$smoke_dir/loop_executor_token"
printf 'LOOP_EXECUTOR_SECRET_SMOKE=smoke-only\n' > "$smoke_dir/.env.executor"
chmod 600 "$smoke_dir/.env.executor"
export LOOP_AUTH_TOKEN_PATH="$smoke_dir/loop_auth_token"
export LOOP_EXECUTOR_TOKEN_PATH="$smoke_dir/loop_executor_token"
export LOOP_EXECUTOR_ENV_FILE="$smoke_dir/.env.executor"

cleanup() {
  docker compose ps -a || true
  docker compose logs --no-color --tail=100 || true
  docker compose down -v || true
  rm -f "$smoke_dir/loop_auth_token" "$smoke_dir/loop_executor_token" "$smoke_dir/.env.executor"
  rmdir "$smoke_dir"
}
trap cleanup EXIT

docker compose up -d --build
printf 'Smoke: app authentication and capability discovery\n'
url=http://127.0.0.1:${LOOP_PORT:-3000}
for attempt in $(seq 1 30); do
  if curl --silent --fail "$url/api/health" | grep -q '"status":"ok"'; then
    break
  fi
  sleep 2
done

curl --silent --fail "$url/api/health" | grep -q '"status":"ok"'
test "$(curl --silent --output /dev/null --write-out '%{http_code}' "$url/api/workflows")" = 401
token=$(cat "$LOOP_AUTH_TOKEN_PATH")
curl --silent --fail --header "Authorization: Bearer $token" "$url/api/workflows" | grep -q '^\[\]$'
curl --silent --fail --header "Authorization: Bearer $token" "$url/api/executor/capabilities" | grep -q '"id":"scripts","name":"Scripts and workspace"'
curl --silent --fail --header "Authorization: Bearer $token" "$url/api/executor/secrets" | grep -q '"SMOKE"'

printf 'Smoke: isolated command execution and secret redaction\n'
executor_token=$(cat "$LOOP_EXECUTOR_TOKEN_PATH")
executor_request=$(node -e "process.stdout.write(JSON.stringify({workflowId:'compose-smoke',operation:'run',argv:['node','-e','process.stdout.write(process.env.LOOP_EXECUTOR_TOKEN_FILE || \"isolated\")']}))")
executor_result=$(curl --silent --show-error --header "Authorization: Bearer $executor_token" --header 'Content-Type: application/json' --data "$executor_request" http://127.0.0.1:3199/execute)
printf 'Worker command result: %s\n' "$executor_result"
echo "$executor_result" | grep -q '"stdout":"isolated"'
secret_request=$(node -e "process.stdout.write(JSON.stringify({workflowId:'compose-smoke',operation:'run',argv:['node','-e','process.stdout.write(process.env.SMOKE)'],secrets:{SMOKE:'smoke-only'}}))")
secret_result=$(curl --silent --show-error --header "Authorization: Bearer $executor_token" --header 'Content-Type: application/json' --data "$secret_request" http://127.0.0.1:3199/execute)
echo "$secret_result" | grep -q '\[redacted secret\]'

workflow='{"id":"docker-smoke","goal":"Verify restart persistence","metric":{"name":"quality","direction":"maximize"},"status":"draft","schedule":{"type":"manual"},"nodes":[{"id":"agent","type":"agent","provider":"mock","instructions":"verification"}],"edges":[],"entry":"agent"}'
printf 'Smoke: workflow creation, execution and history persistence\n'
curl --silent --fail \
  --header "Authorization: Bearer $token" \
  --header 'Content-Type: application/json' \
  --data "$workflow" \
  "$url/api/workflows" | grep -q '"version"'

curl --silent --fail --request POST \
  --header "Authorization: Bearer $token" \
  "$url/api/workflows/docker-smoke/preview" | grep -q '"runId"'

version=$(curl --silent --fail --header "Authorization: Bearer $token" \
  "$url/api/workflows/docker-smoke" | node -p "JSON.parse(require('node:fs').readFileSync(0)).version")
curl --silent --fail --header "Authorization: Bearer $token" \
  --header 'Content-Type: application/json' --data "{\"version\":\"$version\"}" \
  "$url/api/workflows/docker-smoke/activate" | grep -q '"status":"active"'
run=$(curl --silent --fail --request POST --header "Authorization: Bearer $token" \
  "$url/api/workflows/docker-smoke/run" | node -p "JSON.parse(require('node:fs').readFileSync(0)).id")
for attempt in $(seq 1 20); do
  if curl --silent --fail --header "Authorization: Bearer $token" "$url/api/workflows/docker-smoke/runs/$run" | grep -q '"state":"succeeded"'; then
    break
  fi
  sleep 1
done
curl --silent --fail --header "Authorization: Bearer $token" "$url/api/workflows/docker-smoke/runs/$run" | grep -q '"state":"succeeded"'

docker compose restart
for attempt in $(seq 1 30); do
  if curl --silent --fail --header "Authorization: Bearer $token" "$url/api/workflows/docker-smoke" | grep -q '"docker-smoke"'; then
    if curl --silent --fail --header "Authorization: Bearer $token" "$url/api/workflows/docker-smoke/runs/$run" | grep -q '"workflowId":"docker-smoke"'; then
      exit 0
    fi
  fi
  sleep 2
done

echo "Workflow did not survive container restart" >&2
exit 1
