#!/usr/bin/env bash
set -euo pipefail

mkdir -p secrets
chmod 700 secrets
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" > secrets/loop_auth_token
chmod 600 secrets/loop_auth_token

cleanup() {
  docker compose ps -a || true
  docker compose logs --no-color --tail=100 || true
  docker compose down -v
}
trap cleanup EXIT

docker compose up -d --build
url=http://127.0.0.1:${LOOP_PORT:-3000}
for attempt in $(seq 1 30); do
  if curl --silent --fail "$url/api/health" | grep -q '"status":"ok"'; then
    break
  fi
  sleep 2
done

curl --silent --fail "$url/api/health" | grep -q '"status":"ok"'
test "$(curl --silent --output /dev/null --write-out '%{http_code}' "$url/api/workflows")" = 401
token=$(cat secrets/loop_auth_token)
curl --silent --fail --header "Authorization: Bearer $token" "$url/api/workflows" | grep -q '^\[\]$'

workflow='{"id":"docker-smoke","goal":"Verify restart persistence","metric":{"name":"quality","direction":"maximize"},"status":"draft","schedule":{"type":"manual"},"nodes":[{"id":"agent","type":"agent","provider":"mock","instructions":"verification"}],"edges":[],"entry":"agent"}'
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
