#!/bin/sh
set -eu

if [ -n "${LOOP_AUTH_TOKEN_FILE:-}" ]; then
  # Compose file secrets retain host ownership and 0600 permissions.
  # Keep the runtime copy root-owned and readable only by the app group.
  install -d -o root -g loop -m 0750 /run/loop-harness
  install -o root -g loop -m 0440 "$LOOP_AUTH_TOKEN_FILE" /run/loop-harness/auth-token
  export LOOP_AUTH_TOKEN_FILE=/run/loop-harness/auth-token
fi

if [ -n "${LOOP_EXECUTOR_TOKEN_FILE:-}" ]; then
  install -d -o root -g loop -m 0750 /run/loop-harness
  install -o root -g loop -m 0440 "$LOOP_EXECUTOR_TOKEN_FILE" /run/loop-harness/executor-token
  export LOOP_EXECUTOR_TOKEN_FILE=/run/loop-harness/executor-token
fi

if [ -n "${LOOP_SETTINGS_KEY_FILE:-}" ]; then
  install -d -o root -g loop -m 0750 /run/loop-harness
  install -o root -g loop -m 0440 "$LOOP_SETTINGS_KEY_FILE" /run/loop-harness/settings-key
  export LOOP_SETTINGS_KEY_FILE=/run/loop-harness/settings-key
fi

if [ -n "${LOOP_GOOGLE_CREDENTIALS:-}" ]; then
  install -d -o root -g loop -m 0750 /run/loop-harness /run/loop-harness/google
  for service in adsense search-console; do
    install -d -o root -g loop -m 0750 "/run/loop-harness/google/$service"
    for name in client.json token.json; do
      install -o root -g loop -m 0440 "$LOOP_GOOGLE_CREDENTIALS/$service/$name" "/run/loop-harness/google/$service/$name"
    done
  done
  export LOOP_GOOGLE_CREDENTIALS=/run/loop-harness/google
fi

if [ -n "${LOOP_LETTERPAD_NEWSROOM_ENV_FILE:-}" ]; then
  install -d -o root -g loop -m 0750 /run/loop-harness
  install -o root -g loop -m 0440 "$LOOP_LETTERPAD_NEWSROOM_ENV_FILE" /run/loop-harness/newsroom-env
  export LOOP_LETTERPAD_NEWSROOM_ENV_FILE=/run/loop-harness/newsroom-env
fi

if [ -n "${LOOP_HERMES_READ_TOKEN_FILE:-}" ]; then
  install -d -o root -g loop -m 0750 /run/loop-harness
  install -o root -g loop -m 0440 "$LOOP_HERMES_READ_TOKEN_FILE" /run/loop-harness/hermes-read-token
  export LOOP_HERMES_READ_TOKEN_FILE=/run/loop-harness/hermes-read-token
fi

exec gosu loop "$@"
