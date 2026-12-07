# v1.4.0 - Answer feedback, production metrics and audit fixes

Live application: https://pakistan-north-travel-ai.streamlit.app/

v1.4 makes production quality measurable and fixes the bugs found in the
[2026-12-07 audit](AUDIT_2026-12-07.md). Models, the 49-vector index, quotas and
production tracing settings are unchanged. No new environment variables are needed:
feedback and metrics use the existing `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.

## Answer feedback

- 👍/👎 under every new chat answer. After 👎, an optional reason from a fixed list:
  wrong or not in the guide, missing information, didn't answer my question,
  sources don't match, other. There is no free-text field.
- Stored per answer in `{north-tours:feedback:v1}`:
  - a random message ID;
  - the rating and reason code;
  - the UTC date;
  - flags for how the answer was produced: `not_found`, `fallback`, `rewritten`, `omitted`, `recommendation`.

  Records expire after 180 days. Changing or retracting a vote updates the totals in one atomic step.
- Answers from before v1.4 have no message ID and show no rating control.
- The Google Form buttons remain for general feedback and tester sign-up.

## Production metrics

One best-effort write per chat turn to `{north-tours:metrics:v1}:day:<UTC date>`. It runs
in a background thread, so a slow store never delays an answer. Records expire after 90 days. They hold:

- outcomes: ok, rate-limited, failed;
- `NOT_FOUND`, `source_fallback`, rewrite, rewrite-fallback, recommendation and omitted-detail counts;
- latency per graph node and in total, as sum, count and fixed buckets: 0.5, 1, 2, 5, 10 and 30 s.

`python metrics.py report --days 7` prints rates, mean and approximate p50/p95 latency
per node, and feedback totals. No question, answer or passage text is recorded.

## Audit fixes

| ID | Fix |
|---|---|
| B1 | A motorbike plan that warns "avoid the M-1" is no longer withheld; plans actually routed on a motorway still are. |
| B2 | Recommendation searches embed the earlier user questions, not whole previous answers (about 855 → 200 characters per search in a live check). |
| B3 | Removed the unused clarification path. |
| B4 | Follow-ups that name no place ("How long does the trek take?", "Any hotels?") are rewritten with the earlier destination. This adds one generation call to such turns. |
| B5 | The query-embedding cache moves from a JSON file to SQLite (`data/query_embeddings.sqlite3`), migrated automatically from the old file. |
| B6 | Missing guidance topics or model notes no longer downgrade a plan with every requested day. |

The planner prompt no longer tells the model to mark a plan partial because some details
are missing. In a live check, the 6-day Islamabad → Skardu car plan changed from partial to complete.

## Profiles

- Hunza / Nagar: budget guesthouses, PKR 1,500–3,500/night, often shared bathroom (PDF pages 20–22).
- New `chapursan`: Sost → Zood Khun approach, Wakhi guesthouses/homestays, June–August (PDF pages 26–28).
- New `shigar`: 45 km / 40–50 min from Skardu, Shigar Fort as a Serena heritage hotel (PDF pages 40–42).

All quotes are pinned to their chunk hashes. In a live check, all three were retrieved and cited correctly.

## Deployment

On a Streamlit hot update from v1.3, the app reloads the changed modules once and
rebuilds cached clients and the profile catalog. Session quotas and the shared limiter are kept.

## Verification

- `verify_feedback_metrics.py` covers:
  - vote changes and invalid input;
  - timed and untimed runs returning the same state;
  - each metric flag;
  - the UI writing one feedback record per click and one metrics record per turn;
  - no stored content;
  - the hot-update refresh.
- `verify_recommendations.py` (63 tests), `verify_v1_3_release.py`, `verify_usage.py`,
  `verify_quota_windows.py` and `verify_migration.py` pass with recommendations on and off.
- Known, pre-existing: `verify_conversation.py`, `verify_planner.py`, `verify_simplification.py`
  and `verify_usage_stats.py` fail with recommendations enabled because their synthetic models
  do not answer the recommendation schema. They pass with `ENABLE_RECOMMENDATIONS=false`.

## Known limitations

- Production writes to Upstash were tested only against a fake store, not the live database.
- Latency buckets give approximate percentiles, not exact ones.
- Live checks were single runs during heavy Gemini 503 load, not a benchmark.
