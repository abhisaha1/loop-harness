#!/bin/sh
set -eu

if [ -n "${LOOP_AUTH_TOKEN_FILE:-}" ]; then
  # Compose file secrets retain host ownership and 0600 permissions.
  # Keep the runtime copy root-owned and readable only by the app group.
  install -d -o root -g loop -m 0750 /run/loop-harness
  install -o root -g loop -m 0440 "$LOOP_AUTH_TOKEN_FILE" /run/loop-harness/auth-token
  export LOOP_AUTH_TOKEN_FILE=/run/loop-harness/auth-token
fi

exec gosu loop "$@"
