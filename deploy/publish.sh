#!/usr/bin/env bash
# Publishes the current commit. The server builds it, checks it, and goes back to the old one if it is not healthy.
set -euo pipefail
cd "$(dirname "$0")/.."
host=${NORTH_HOST:-oracle-devbox}
# Changed files, and new ones inside the site's own folders. Other untracked files here are not part of it.
[[ -z $(git status --porcelain -uno -- '*.py' api web places.json requirements-api.txt; git status --porcelain -- api web) ]] || { echo "Commit your changes first: only committed code is published." >&2; exit 1; }
commit=$(git rev-parse HEAD)
# What the site does not need. The field notes' texts are in data/; of knowledge/ only their list of names is read.
left_out=(':!evals' ':!docs' ':!tools' ':!knowledge/**/*.md' ':!knowledge/field_notes/facts' ':!assets' ':!deploy' ':!verify_*' ':!web/test')
# Files the API reads while it answers. Without one it goes on quietly and answers worse, so nobody would notice.
needed=(knowledge/field_notes/registry.json data/field_notes/chroma/chroma.sqlite3 data/chroma/chroma.sqlite3 data/destination_profiles.json places.json)
sent=$(git archive --format=tar "$commit" -- . "${left_out[@]}" | tar -t)
for file in "${needed[@]}"; do grep -qxF "$file" <<< "$sent" || { echo "$file would be missing on the server. Nothing was published." >&2; exit 1; }; done
[[ ${1:-} != --check ]] || { echo "Ready to publish ${commit:0:7}: $(wc -l <<< "$sent") files."; exit 0; }
git archive --format=tar "$commit" -- . "${left_out[@]}" |
  ssh "$host" sudo /usr/local/sbin/north-tours-release "$commit"
