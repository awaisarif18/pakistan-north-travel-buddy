# Running the live site

The site runs at https://north.awaisarif.tech on the Oracle server, beside the other sites there and separate from them:
its own system user, folders, database, ports and Node copy.

| Part | Where |
|---|---|
| Website | `north-tours-web`, 127.0.0.1:3411 |
| API | `north-tours-api`, 127.0.0.1:3410, one worker |
| Database | `north_tours` in the server's Postgres |
| Releases | `/srv/north-tours/releases/<commit>`, `current` points at the live one |
| Settings | `/etc/north-tours/api.env`, `web.env` (root and the site's user only) |
| Address | `/etc/caddy/north-tours.caddy`, one `import` line in the Caddyfile |

## Everyday

Run these from the project folder in Git Bash.

| To | Run |
|---|---|
| Publish the current commit | `bash deploy/publish.sh` |
| Change an API key: edit `.env` or `web/.env.local`, then | `bash deploy/send-settings.sh` |
| Update the server's own scripts | `bash deploy/setup.sh` |
| See what the site is saying | `ssh oracle-devbox sudo journalctl -u north-tours-api -u north-tours-web -n 50` |

The server builds each release itself, backs up the database, switches over, and checks that the API and the website
answer. If they do not, the previous release goes back and the command fails. Only committed code is published.
`bash deploy/publish.sh --check` only says whether the commit has every file the API reads; publishing stops by itself when one is missing.

## Who sees the numbers

`OWNER_EMAILS` in `/etc/north-tours/web.env`, separated by commas, may open `/numbers`. Restart `north-tours-web` after a change.

## Backups and alerts

- **Nightly** at about 03:15 UTC, to the same Oracle Object Storage bucket as the blog, in `north-tours/daily`. Kept 15 days.
- **Monthly test restore** into a spare database, compared with the live one.
- **Every five minutes** a check of the public address, the API and the age of the last backup. It emails once per
  problem, on the second failed check, through the alert the blog already uses.

To restore: stop both services, then `pg_restore --clean --if-exists --no-owner --role=north_tours -d north_tours <file>` as
the `postgres` user, and start them again.

## Before search engines

A release says `noindex` until the server is told otherwise:

```
echo yes | ssh oracle-devbox sudo tee /etc/north-tours/site-live
```

It takes effect with the next published commit.

## First installation

1. `bash deploy/setup.sh`, then `bash deploy/send-settings.sh`, then `bash deploy/publish.sh`. Nothing is public yet.
2. `ssh oracle-devbox sudo bash north-tours-setup/server/go-live.sh` switches the address on. It keeps
   `Caddyfile.before-north-tours` and puts it back if the new file is not valid.
3. In Google Auth Platform, add `https://north.awaisarif.tech/api/auth/callback/google` and publish the app.
