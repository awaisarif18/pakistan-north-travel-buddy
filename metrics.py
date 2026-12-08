"""Content-free daily production metrics in Upstash: outcome counts and per-node latency histograms.

Run `python metrics.py report --days 7` for rates, approximate latency percentiles and feedback totals.
"""

import argparse
from collections import Counter
from datetime import datetime, timedelta, timezone
import re
import threading

import usage_stats

NAMESPACE = "north-tours:metrics:v1"
RETENTION_SECONDS = 90 * 24 * 60 * 60
BUCKETS = (500, 1000, 2000, 5000, 10000, 30000)  # Upper bounds in ms; anything slower counts as "inf".
OUTCOMES = ("ok", "rate_limited", "failed")
PROVIDERS = ("coralbricks", "gemini_fallback", "gemini")  # Which model answered each generation call.
FIELD = re.compile(r"[a-z0-9_:]{1,80}")
# KEYS: day hash. ARGV: ttl, then field/increment pairs. One request per chat turn.
INCREMENT = """
for i = 2, #ARGV, 2 do
  if not string.match(ARGV[i], '^[a-z0-9_:]+$') or not string.match(ARGV[i + 1] or '', '^%d+$') then
    return redis.error_reply('Invalid metric')
  end
end
for i = 2, #ARGV, 2 do redis.call('HINCRBY', KEYS[1], ARGV[i], ARGV[i + 1]) end
redis.call('EXPIRE', KEYS[1], ARGV[1])
return 1
"""


def day_key(day, namespace=NAMESPACE):
    if not re.fullmatch(r"[a-zA-Z0-9:-]{1,120}", namespace):
        raise ValueError("Invalid metrics namespace.")
    return "{" + namespace + "}:day:" + day.isoformat()


def _latency(fields, name, ms):
    bucket = next((str(limit) for limit in BUCKETS if ms <= limit), "inf")
    fields[f"ms:{name}:sum"] += ms
    fields[f"ms:{name}:n"] += 1
    fields[f"ms:{name}:le{bucket}"] += 1


def chat_fields(result, timings, outcome, *, not_found_text, omitted_note, providers=()):
    """Counts derived from graph state flags, node names and provider labels only; no text is copied."""
    if outcome not in OUTCOMES:
        raise ValueError("Unknown outcome.")
    fields, timings = Counter({"chat_total": 1, f"outcome:{outcome}": 1}), timings or {}
    for provider in providers:
        if provider in PROVIDERS:
            fields[f"provider:{provider}"] += 1
    fields["turn_used_fallback"] += "gemini_fallback" in providers
    if result:
        answer = result.get("answer") or {}
        fields["not_found"] += answer.get("text") == not_found_text
        fields["source_fallback"] += bool(result.get("recommendation_note"))
        fields["rewrite_fallback"] += bool(result.get("rewrite_fallback"))
        fields["omitted"] += omitted_note in answer.get("app_notes", [])
    fields["rewrite"] += "rewrite_question" in timings
    fields["recommend"] += "recommend_destinations" in timings
    for node, ms in timings.items():
        if FIELD.fullmatch(node) and isinstance(ms, int) and ms >= 0:
            _latency(fields, node, ms)
    if outcome == "ok" and timings:
        _latency(fields, "total", sum(timings.values()))
    return {k: v for k, v in fields.items() if v}


def record_chat(result, timings, outcome, *, not_found_text, omitted_note, providers=(), namespace=NAMESPACE, command=None):
    """One best-effort write; returns False instead of raising."""
    try:
        fields = chat_fields(result, timings, outcome, not_found_text=not_found_text, omitted_note=omitted_note,
                             providers=providers)
        key = day_key(datetime.now(timezone.utc).date(), namespace)
        pairs = [str(item) for field, count in sorted(fields.items()) for item in (field, count)]
        return (command or usage_stats._command)(["EVAL", INCREMENT, "1", key, str(RETENTION_SECONDS), *pairs]) == 1
    except Exception:
        return False


def record_chat_async(result, timings, outcome, **kwargs):
    # Never delay the answer on a slow metrics store; the thread touches no Streamlit state. The transport
    # is resolved now, so a thread finishing later still uses the one active when the turn completed.
    kwargs.setdefault("command", usage_stats._command)
    kwargs["providers"] = tuple(kwargs.get("providers", ()))
    thread = threading.Thread(target=record_chat, args=(result, dict(timings), outcome), kwargs=kwargs, daemon=True)
    thread.start()
    return thread


def read_days(days, *, namespace=NAMESPACE):
    today = datetime.now(timezone.utc).date()
    rows = {}
    for offset in range(days):
        day = today - timedelta(days=offset)
        values = usage_stats._command(["HGETALL", day_key(day, namespace)])
        if isinstance(values, list) and values:
            rows[day.isoformat()] = {str(k): int(v) for k, v in zip(values[::2], values[1::2])}
    return rows


def percentile(counts, name, q):
    """Upper bucket bound holding the q-th fraction of samples; an approximation, not an exact percentile."""
    total = counts.get(f"ms:{name}:n", 0)
    seen = 0
    for bound in (*map(str, BUCKETS), "inf"):
        seen += counts.get(f"ms:{name}:le{bound}", 0)
        if total and seen >= q * total:
            return f"<={bound} ms" if bound != "inf" else f">{BUCKETS[-1]} ms"
    return "n/a"


def report(rows, feedback_totals):
    lines, overall = [], Counter()
    for day in sorted(rows):
        overall.update(rows[day])
    for label, counts in [*sorted(rows.items()), ("all", overall)]:
        total = counts.get("chat_total", 0)
        ok = counts.get("outcome:ok", 0)
        rate = lambda n, d: f"{n / d:.1%}" if d else "n/a"
        lines.append(f"{label}: chats={total} ok={ok} failed={counts.get('outcome:failed', 0)} "
                     f"rate_limited={counts.get('outcome:rate_limited', 0)} | NOT_FOUND {rate(counts.get('not_found', 0), ok)} "
                     f"| source_fallback {rate(counts.get('source_fallback', 0), ok)} "
                     f"(of recommendation passes {rate(counts.get('source_fallback', 0), counts.get('recommend', 0))}) "
                     f"| rewrite {rate(counts.get('rewrite', 0), total)} | rewrite_fallback {rate(counts.get('rewrite_fallback', 0), total)} "
                     f"| omitted {rate(counts.get('omitted', 0), ok)}")
        coral, fallback, gemini = (counts.get(f"provider:{name}", 0) for name in PROVIDERS)
        lines.append(f"  generation calls: coralbricks={coral} gemini_fallback={fallback} gemini_only={gemini} "
                     f"| fallback rate {rate(fallback, coral + fallback)} of Coral Bricks attempts "
                     f"| chats that needed the fallback {rate(counts.get('turn_used_fallback', 0), total)}")
    nodes = sorted({k.split(":")[1] for k in overall if k.startswith("ms:")})
    lines.append("latency (all days): node | n | mean | p50 | p95")
    for node in nodes:
        n = overall.get(f"ms:{node}:n", 0)
        mean = f"{overall.get(f'ms:{node}:sum', 0) / n:.0f} ms" if n else "n/a"
        lines.append(f"  {node} | {n} | {mean} | {percentile(overall, node, 0.5)} | {percentile(overall, node, 0.95)}")
    lines.append(f"feedback (all time): up={feedback_totals['up']} down={feedback_totals['down']} "
                 f"reasons={feedback_totals['reasons']}")
    return "\n".join(lines)


if __name__ == "__main__":
    from pathlib import Path
    from dotenv import load_dotenv
    import feedback
    load_dotenv(Path(__file__).with_name(".env"))
    parser = argparse.ArgumentParser(description="Print content-free production metrics.")
    parser.add_argument("action", choices=["report"])
    parser.add_argument("--days", type=int, default=7)
    args = parser.parse_args()
    print(report(read_days(max(1, min(args.days, 90))), feedback.read_feedback()))
