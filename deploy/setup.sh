#!/usr/bin/env bash
# From your computer: prepares the server, or updates its scripts. Changes nothing public.
set -euo pipefail
cd "$(dirname "$0")"
host=${NORTH_HOST:-oracle-devbox}
tar -cf - server | ssh "$host" 'rm -rf ~/north-tours-setup && mkdir ~/north-tours-setup && tar -xf - -C ~/north-tours-setup && sudo bash ~/north-tours-setup/server/setup.sh'
