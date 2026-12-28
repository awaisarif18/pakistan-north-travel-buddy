#!/usr/bin/env bash
# Switches the address on. Adds one line to the Caddyfile, checks the whole file first, and puts it back if anything fails.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
[[ $EUID == 0 ]] || { echo "Run with sudo" >&2; exit 1; }
curl -fso /dev/null -m 10 http://127.0.0.1:3411/ || { echo "The site is not running yet" >&2; exit 1; }
file=/etc/caddy/Caddyfile line="import /etc/caddy/north-tours.caddy"
install -m 644 "$here/north-tours.caddy" /etc/caddy/north-tours.caddy
if ! grep -qxF "$line" "$file"; then
  [[ -f $file.before-north-tours ]] || cp -a "$file" "$file.before-north-tours"
  printf '\n%s\n' "$line" >> "$file"
fi
undo() { cp -a "$file.before-north-tours" "$file"; systemctl reload caddy || true; echo "Put the old Caddyfile back." >&2; exit 1; }
caddy validate --config "$file" --adapter caddyfile &> /tmp/north-caddy.log || { tail -5 /tmp/north-caddy.log >&2; undo; }
systemctl reload caddy || undo
systemctl enable -q --now north-tours-backup.timer north-tours-restore-check.timer north-tours-watch.timer
echo "Address on."
