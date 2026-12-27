"""Per-answer thumbs feedback in Upstash. Stores a random message ID, rating, fixed reason code and
content-free answer flags; never question, answer or passage text."""

from datetime import datetime, timezone
import re
from uuid import UUID

NAMESPACE = "north-tours:feedback:v1"
RETENTION_SECONDS = 180 * 24 * 60 * 60
REASONS = {"incorrect": "Wrong or not in the guide", "missing": "Missing information",
           "irrelevant": "Didn't answer my question", "citations": "Sources don't match", "other": "Other"}
FLAGS = ("not_found", "fallback", "rewritten", "omitted", "recommendation")
# KEYS: message hash, totals hash, reasons hash. ARGV: rating ('' retracts), reason, day, flags, ttl.
RECORD = """
local rating, reason = ARGV[1], ARGV[2]
if rating ~= 'up' and rating ~= 'down' and rating ~= '' then return redis.error_reply('Invalid rating') end
local old = redis.call('HMGET', KEYS[1], 'rating', 'reason')
if old[1] ~= rating then
  if old[1] then redis.call('HINCRBY', KEYS[2], old[1], -1) end
  if rating ~= '' then redis.call('HINCRBY', KEYS[2], rating, 1) end
end
if old[2] ~= reason then
  if old[2] and old[2] ~= '' then redis.call('HINCRBY', KEYS[3], old[2], -1) end
  if reason ~= '' then redis.call('HINCRBY', KEYS[3], reason, 1) end
end
if rating == '' then
  redis.call('DEL', KEYS[1])
else
  redis.call('HSET', KEYS[1], 'rating', rating, 'reason', reason, 'day', ARGV[3], 'flags', ARGV[4])
  redis.call('EXPIRE', KEYS[1], ARGV[5])
end
return redis.call('HMGET', KEYS[2], 'up', 'down')
"""


def keys(message_id, namespace=NAMESPACE):
    if not re.fullmatch(r"[a-zA-Z0-9:-]{1,120}", namespace):
        raise ValueError("Invalid feedback namespace.")
    if not isinstance(message_id, str) or str(UUID(message_id)) != message_id or UUID(message_id).version != 4:
        raise ValueError("Expected an opaque random message ID.")
    base = "{" + namespace + "}"
    return [f"{base}:msg:{message_id}", f"{base}:totals", f"{base}:reasons"]


def answer_flags(turn, *, not_found_text, omitted_note):
    """Describe how an answer was produced without copying any of its text."""
    answer = turn.get("answer", {})
    flags = {"not_found": answer.get("text") == not_found_text,
             "fallback": bool(answer.get("technical_failure")),
             "rewritten": turn.get("retrieval_query", turn.get("question")) != turn.get("question"),
             "omitted": omitted_note in answer.get("app_notes", []),
             "recommendation": bool(turn.get("preferences"))}
    return [name for name in FLAGS if flags[name]]


def _count(value):
    return int(value) if isinstance(value, (int, str)) and re.fullmatch(r"-?[0-9]+", str(value)) else 0


def record(message_id, rating, reason="", flags=(), *, namespace=NAMESPACE):
    """Set, change or retract (rating='') one vote. Returns {'up', 'down'} totals, or None if unavailable."""
    reason = reason if rating == "down" else ""
    if rating not in {"up", "down", ""} or (reason and reason not in REASONS) or any(f not in FLAGS for f in flags):
        return None
    try:
        message_keys = keys(message_id, namespace)
    except (ValueError, TypeError, AttributeError):
        return None
    import usage_stats  # Imports Streamlit; the API only needs the flags above.
    day = datetime.now(timezone.utc).date().isoformat()
    result = usage_stats._command(["EVAL", RECORD, "3", *message_keys, rating, reason, day, ",".join(flags), str(RETENTION_SECONDS)])
    if not isinstance(result, list) or len(result) != 2:
        return None
    return {"up": _count(result[0]), "down": _count(result[1])}


def _hash(values):
    if not isinstance(values, list):
        return {}
    return {str(k): _count(v) for k, v in zip(values[::2], values[1::2])}


def read_feedback(*, namespace=NAMESPACE):
    import usage_stats
    _, totals, reasons = keys("00000000-0000-4000-8000-000000000000", namespace)
    counts = _hash(usage_stats._command(["HGETALL", totals]))
    return {"up": counts.get("up", 0), "down": counts.get("down", 0),
            "reasons": {code: n for code, n in _hash(usage_stats._command(["HGETALL", reasons])).items() if code in REASONS and n}}
