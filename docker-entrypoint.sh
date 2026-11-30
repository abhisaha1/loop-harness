#!/bin/sh
set -eu

if [ -n "${LOOP_AUTH_TOKEN_FILE:-}" ]; then
  # Local Compose file secrets retain host ownership and 0600 permissions.
  # Copy once while privileged, then run only the app as the non-root user.
  install -d -o loop -g loop -m 0700 /run/loop-harness
  install -o loop -g loop -m 0400 "$LOOP_AUTH_TOKEN_FILE" /run/loop-harness/auth-token
  export LOOP_AUTH_TOKEN_FILE=/run/loop-harness/auth-token
fi

exec gosu loop "$@"
