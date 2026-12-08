"""Checks for the 2026-12-07 audit fixes B7, B8 and B11. No network or model calls."""

import os; os.environ["LIVE_DATA"] = "off"  # Offline suite: no live weather, route or place calls.
from datetime import datetime, timezone
import json

import planner
import rag
from gemini_protection import GENERATION_HEADROOM_TOKENS, estimate_tokens
from usage_limits import Policy, ProcessLimiter, UsageLimitError


def token_estimate_checks():
    """B8: input-token estimates stay above measured usage but no longer ~5x too high."""
    # Live Coral Bricks chat answer: invoke_chat saw 10,599 bytes; the provider reported 2,925 input tokens.
    estimate = estimate_tokens(10599, GENERATION_HEADROOM_TOKENS)
    assert 2925 <= estimate <= 2 * 2925, estimate
    # v1.3 baseline calls (Gemini usage metadata), reconstructed at the measured ~4 bytes/token.
    cases = json.loads((rag.ROOT / "evals/v1_3_development_baseline.json").read_text(encoding="utf-8"))["cases"]
    real = [u["usage"]["input_tokens"] for case in cases for u in case["generation_usage"]]
    assert real and all(estimate_tokens((r - 300) * 4, GENERATION_HEADROOM_TOKENS) >= r for r in real)
    # Peak replay: 3 heavy recommendation follow-ups per minute (largest real rewrite/decision/final sizes).
    heavy = [(t - 300) * 4 for t in (577, 4450, 7501)]
    clock = [0.0]
    limiter = ProcessLimiter(Policy(), clock=lambda: clock[0], wall_clock=lambda: datetime(2026, 12, 8, 12, tzinfo=timezone.utc))
    refused = 0
    for minute in range(10):
        for slot in range(3):
            for i, size in enumerate(heavy):
                clock[0] = minute * 60 + slot * 20 + i * 5
                try:
                    with limiter.api_call("generation", input_tokens=estimate_tokens(size, GENERATION_HEADROOM_TOKENS)):
                        pass
                except UsageLimitError:
                    refused += 1
    assert refused == 0, f"{refused} calls refused by the token estimate at the default caps"


def season_query_checks():
    """B7: an unset month asks for the best season instead of searching for the words "Not specified"."""
    base = {"departure": "Islamabad", "destination": "Taobat", "days": 7, "transport": "Car", "budget": "Budget",
            "interests": ["Nature"]}
    unset = planner.prepare_needs({"preferences": {**base, "month": "Not specified"}})["queries"]
    assert not any("Not specified" in q for q in unset)
    assert unset[2] == "Taobat best travel season months closures trekking restrictions safety"
    july = planner.prepare_needs({"preferences": {**base, "month": "July"}})["queries"]
    assert july[2] == "Taobat July travel season closures trekking restrictions safety"  # Unchanged when set.
    assert unset[:2] == july[:2]


if __name__ == "__main__":
    for check in (token_estimate_checks, season_query_checks):
        check()
        print(f"{check.__name__}: pass")
    print("No network or model calls.")
