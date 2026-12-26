#!/bin/bash
# Protocol goes to fd 3 (the real stdout). Anything the native library prints goes to stderr instead.
exec 3>&1 1>&2
exec "${TOUGH_CROWD_NODE:-$HOME/tough-crowd-node/bin/node}" "$(dirname "$0")/worker.js" "$@"
