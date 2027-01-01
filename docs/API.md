# API

A private HTTP API over the same chat and trip graphs that Streamlit uses. The website's server calls it; browsers
never do.

```
browser -> website (Next.js: login, pages) -> API on 127.0.0.1 -> Postgres, guide index, model providers
```

## Run it

1. `pip install -r requirements-api.txt`
2. Set `DATABASE_URL` and `INTERNAL_API_KEY` (32+ random characters) in `.env`, next to the existing keys.
3. `uvicorn api.main:app --host 127.0.0.1 --port 8100 --workers 1`

Tables are created and upgraded at startup from `api/migrations/`. **Run one worker only:** the burst, concurrency and
provider-backoff limits live in that process. Streamlit, while it still runs, counts its own limits separately, so the
two together can use up to twice the daily allowance.

## Who is asking

Every `/v1` request needs two headers, set by the website's server after it has checked the session:

| Header | Value |
|---|---|
| `X-Internal-Key` | `INTERNAL_API_KEY` |
| `X-Subject` | `user:<account id>` or `guest:<random id>` |
| `X-Client-Ip` | The visitor's internet address (guests only). Kept as a keyed hash for about a day, to cap guests who clear their cookies |

People only ever see their own conversations and trips; anyone else's ID answers 404.

## Endpoints

| Method and path | What it does |
|---|---|
| `GET /health` | 200 when the database answers (no headers needed) |
| `GET /v1/config` | Examples, form choices, notices |
| `GET /v1/stats` | Questions answered, trips planned and people signed up since the start, for everyone |
| `GET /v1/numbers` | Counts per day for the owner's page. The website decides who may see it |
| `GET /v1/usage` | Questions and trips left in this window |
| `POST /v1/chat` | Ask a question (stream) |
| `GET /v1/conversations`, `GET` or `DELETE /v1/conversations/{id}` | History |
| `POST /v1/feedback` | `{turn_id, rating: "up", "down" or "", reason}` |
| `POST /v1/trips` | Plan a trip (stream) |
| `GET /v1/trips`, `GET` or `DELETE /v1/trips/{id}` | Saved trips |
| `GET /v1/trips/{id}/export/{md, html, ics}` | Downloads |
| `GET /v1/passport`, `POST /v1/passport` | A member's painted places, yearly list and traveler; change them with `{"add": {"passu": null}, "remove": [], "wishes": {"2027": []}, "person": 1}`. Guests get 403: theirs stays in the browser |
| `POST /v1/passport/link`, `DELETE /v1/passport/link` | Make or rename a passport's public page with `{"name": "Awais"}`, or take it back |
| `GET /v1/public/{link}` | A shared passport, for the website only: name, traveler, places, claimed badges |
| `GET /v1/crews`, `POST /v1/crews` | A member's crew trucks; make one with `{"name", "place", "when", "night", "called", "person"}` |
| `GET`, `POST`, `DELETE /v1/crews/{id}` | See a truck (anyone with the address), change or delete it (its owner) |
| `POST /v1/crews/{id}/seat`, `DELETE /v1/crews/{id}/seats/{n}`, `GET /v1/crews/{id}/faces/{n}` | Take or change one's seat, empty one, and a friend's photo |
| `GET /v1/pages`, `POST /v1/pages` | A member's trip pages; keep a new one with `{"title", "called", "when", "km", "items": [{"place", "caption", "photo"}]}` |
| `GET`, `POST`, `DELETE /v1/pages/{id}` | See a page (its owner by its id, anyone by its link), change or delete it. An item with its `id` and `"keep": true` holds on to its photo |
| `POST`, `DELETE /v1/pages/{id}/link`, `GET /v1/pages/{id}/photos/{photo}` | Give friends an address or take it back, and one photo |
| `POST /v1/claim` | Move a guest's saved items into the signed-in account: `{"guest_id": "..."}` |
| `DELETE /v1/me` | Delete everything a person saved |

## Streams

`POST /v1/chat` takes `{question, conversation_id?, request_id?}`; `POST /v1/trips` takes the trip form plus optional
`start_date` and `request_id`. Both answer with server-sent events:

- `step`: progress text while it works.
- `preview` (trips): route, map and weather, a few seconds before the plan.
- `answer` or `trip`: the finished result. The text arrives whole, not word by word, because its citations are checked
  first.
- `error`: `{code, message}` if it fails after starting.

Send a `request_id` (UUID) you keep. If the connection drops, the run still finishes and is saved; sending the same
request again returns that answer without using another question. While it is still running, the repeat answers
409 `duplicate`: wait and retry.

Texts are Markdown with citations as `[^1]`, numbered into the `citations` list.

## Errors

`{"error": {"code", "message"}}`, where the message is safe to show.

| Status | Codes |
|---|---|
| 401, 400 | `unauthorized`, `invalid` headers |
| 404 | `not_found` |
| 409 | `duplicate` |
| 422 | `invalid` input |
| 429 | `quota`, `cooldown` |
| 503 | `busy`, `provider_busy`, `daily_limit`, `unavailable` |

## Tests

`python verify_api.py` needs a throwaway Postgres (command at the top of the file). It makes no paid calls.
