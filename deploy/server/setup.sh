#!/usr/bin/env bash
# Prepares the server for North Tours. Safe to run again. Touches nothing of the other sites, and nothing public:
# the address is switched on separately by go-live.sh.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
[[ $EUID == 0 ]] || { echo "Run with sudo" >&2; exit 1; }

id north-tours &>/dev/null || useradd --system --home-dir /srv/north-tours --shell /usr/sbin/nologin north-tours
install -d -o root -g root -m 755 /srv/north-tours
install -d -o north-tours -g north-tours -m 755 /srv/north-tours/releases /srv/north-tours/venvs /srv/north-tours/.cache
install -d -o root -g north-tours -m 750 /etc/north-tours
[[ -d /opt/north-tours-node ]] || cp -a /opt/awais-tech-node /opt/north-tours-node

sql() { runuser -u postgres -- psql -Atq "$@"; }
if [[ ! -f /etc/north-tours/api.env ]]; then
  password=$(openssl rand -hex 24) key=$(openssl rand -hex 32)
  if [[ -z $(sql -c "SELECT 1 FROM pg_roles WHERE rolname = 'north_tours'") ]]; then sql -c "CREATE ROLE north_tours LOGIN"; fi
  printf "ALTER ROLE north_tours PASSWORD '%s'\n" "$password" | sql
  [[ -n $(sql -c "SELECT 1 FROM pg_database WHERE datname = 'north_tours'") ]] || sql -c "CREATE DATABASE north_tours OWNER north_tours" -c "REVOKE CONNECT ON DATABASE north_tours FROM PUBLIC"
  database="postgresql://north_tours:$password@127.0.0.1:5432/north_tours"
  umask 077
  printf '%s\n' "DATABASE_URL=$database" "INTERNAL_API_KEY=$key" > /etc/north-tours/api.env
  printf '%s\n' "DATABASE_URL=$database" "INTERNAL_API_KEY=$key" "API_URL=http://127.0.0.1:3410" "BETTER_AUTH_URL=https://north.awaisarif.tech" \
    "BETTER_AUTH_SECRET=$(openssl rand -hex 32)" > /etc/north-tours/web.env
  chown root:north-tours /etc/north-tours/*.env; chmod 640 /etc/north-tours/*.env
  umask 022
fi
install -m 755 "$here"/north-tours-{backup,restore-check,watch,settings,release} /usr/local/sbin/
install -m 644 "$here"/north-tours-*.{service,timer} /etc/systemd/system/
systemctl daemon-reload
echo "Ready. Settings so far: $(cut -d= -f1 /etc/north-tours/api.env /etc/north-tours/web.env | sort -u | tr '\n' ' ')"
