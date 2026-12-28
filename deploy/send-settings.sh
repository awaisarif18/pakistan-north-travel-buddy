#!/usr/bin/env bash
# Sends the API keys and the Google sign-in client from your .env files straight to the server. Shows names, never values.
set -euo pipefail
cd "$(dirname "$0")/.."
host=${NORTH_HOST:-oracle-devbox}
names='GEMINI_API_KEY|GEMINI_CHAT_MODEL|GEMINI_EMBEDDING_MODEL|CORALBRICKS_API_KEY|CORALBRICKS_CHAT_MODEL|GEOAPIFY_API_KEY|GOOGLE_CLIENT_ID|GOOGLE_CLIENT_SECRET|RESEND_API_KEY'
cat .env <(echo) web/.env.local | grep -E "^($names)=" | ssh "$host" sudo /usr/local/sbin/north-tours-settings
