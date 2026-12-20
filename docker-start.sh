#!/bin/sh
# Start-up script for the Docker image.
#
# Railway mounts its volume owned by root, so the app needs the service setting RAILWAY_RUN_UID=0 to
# write there. When the container starts as root, this script gives the data folder to the "node" user
# and then runs the app as "node", so the app itself never runs as root. Started as "node" (the image
# default, other hosts, local Docker), it just runs the app.
set -eu

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR"
  # -h: change links themselves, never what they point to.
  chown -hR node:node "$DATA_DIR"
  exec setpriv --reuid=node --regid=node --init-groups --no-new-privs -- "$@"
fi

exec "$@"
