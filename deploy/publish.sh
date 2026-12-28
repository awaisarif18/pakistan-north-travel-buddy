#!/usr/bin/env bash
# Publishes the current commit. The server builds it, checks it, and goes back to the old one if it is not healthy.
set -euo pipefail
cd "$(dirname "$0")/.."
host=${NORTH_HOST:-oracle-devbox}
[[ -z $(git status --porcelain -- '*.py' api web places.json requirements-api.txt) ]] || { echo "Commit your changes first: only committed code is published." >&2; exit 1; }
commit=$(git rev-parse HEAD)
git archive --format=tar "$commit" -- . ':!evals' ':!docs' ':!tools' ':!knowledge' ':!assets' ':!deploy' ':!verify_*' ':!web/test' |
  ssh "$host" sudo /usr/local/sbin/north-tours-release "$commit"
