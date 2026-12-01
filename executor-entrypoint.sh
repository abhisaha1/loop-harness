#!/bin/sh
set -eu
install -d -o root -g root -m 0700 /run/loop-executor
install -o root -g root -m 0400 "$LOOP_EXECUTOR_TOKEN_FILE" /run/loop-executor/token
export LOOP_EXECUTOR_TOKEN_FILE=/run/loop-executor/token
exec node /app/server.mjs
