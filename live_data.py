"""Best-effort live data (Geoapify, Open-Meteo): server-side only, cached and budgeted.

Every failure (disabled, no key, budget spent, timeout, HTTP error, bad JSON) returns None, so callers
fall back to the guide-only behaviour. Request URLs carry the Geoapify key and are never logged.
"""

from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import threading
import time
from urllib.parse import urlencode, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

ALLOWED_HOSTS = {"api.geoapify.com", "api.open-meteo.com", "archive-api.open-meteo.com"}
CACHE_PATH = Path(__file__).resolve().parent / "data" / "live_cache.sqlite3"
MINUTE, HOUR, DAY = 60, 3600, 86400
GEOAPIFY_ATTRIBUTION = ("Powered by [Geoapify](https://www.geoapify.com/) · "
                        "[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)")
OPEN_METEO_ATTRIBUTION = "[Weather data by Open-Meteo.com](https://open-meteo.com/)"


def enabled():
    return os.getenv("LIVE_DATA", "on").strip().lower() not in {"off", "false", "0", "no"}


def geoapify_key():
    return os.getenv("GEOAPIFY_API_KEY", "").strip()


def timeout_seconds():
    try:
        return max(1.0, float(os.getenv("LIVE_TIMEOUT_SECONDS", "6")))
    except ValueError:
        return 6.0


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None  # Never forward a keyed URL to another host.


_HTTP = build_opener(_NoRedirect())


def _open(request, timeout):
    """The single network call; offline suites patch this."""
    with _HTTP.open(request, timeout=timeout) as response:
        return json.loads(response.read(4_000_000))


class CreditGuard:
    """Process-local Geoapify budget: credits per UTC day (the provider's quota) and requests per second."""

    def __init__(self, clock=time.monotonic, today=lambda: datetime.now(timezone.utc).date()):
        self.clock, self.today = clock, today
        self.lock = threading.Lock()
        self.day, self.used, self.recent = None, 0.0, []

    def limit(self):
        try:
            return max(0, int(os.getenv("GEOAPIFY_CREDITS_PER_DAY", "2500")))
        except ValueError:
            return 2500

    def take(self, credits):
        with self.lock:
            if self.day != self.today():
                self.day, self.used = self.today(), 0.0
            if self.used + credits > self.limit():
                return False
            now = self.clock()
            self.recent = [t for t in self.recent if now - t < 1.0]
            if len(self.recent) >= 4:
                return False  # The free plan allows 5/s; a burst is skipped rather than queued.
            self.recent.append(now)
            self.used += credits
            return True


GUARD = CreditGuard()
_CACHE_LOCK = threading.Lock()


def _cache(action, key, value=None, ttl=0):
    try:
        with _CACHE_LOCK, closing(sqlite3.connect(CACHE_PATH, timeout=2)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS live (key TEXT PRIMARY KEY, saved REAL, value TEXT)")
            if action == "get":
                row = db.execute("SELECT saved, value FROM live WHERE key = ?", (key,)).fetchone()
                return json.loads(row[1]) if row and time.time() - row[0] < ttl else None
            db.execute("INSERT OR REPLACE INTO live VALUES (?, ?, ?)", (key, time.time(), json.dumps(value)))
            db.execute("DELETE FROM live WHERE saved < ?", (time.time() - 31 * DAY,))
    except (sqlite3.Error, OSError, ValueError, TypeError):
        return None  # A read-only or missing data directory only disables caching.


def fetch(url, params, *, ttl, credits=0, body=None, keyed=False):
    """GET (or POST with a JSON body) one allowlisted endpoint; returns parsed JSON or None."""
    if not enabled() or urlparse(url).hostname not in ALLOWED_HOSTS:
        return None
    key = geoapify_key() if keyed else ""
    if keyed and not key:
        return None
    cache_key = hashlib.sha256(json.dumps([url, sorted(params.items()), body], default=str).encode()).hexdigest()
    cached = _cache("get", cache_key, ttl=ttl)
    if cached is not None:
        return cached
    if keyed and not GUARD.take(credits):
        return None
    query = urlencode({**params, **({"apiKey": key} if keyed else {})})
    data = json.dumps(body).encode() if body is not None else None
    request = Request(f"{url}?{query}", data=data, method="POST" if data else "GET",
                      headers={"Accept": "application/json", "Content-Type": "application/json",
                               "User-Agent": "north-tours-ai/1.5"})
    try:
        result = _open(request, timeout_seconds())
    except Exception:
        return None
    if not isinstance(result, dict) or result.get("error"):
        return None
    _cache("put", cache_key, result)
    return result
