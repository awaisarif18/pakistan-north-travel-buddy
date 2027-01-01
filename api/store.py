"""Postgres storage: conversations, trips, per-person limits, provider allowance and feedback. All SQL lives here."""

from pathlib import Path
import secrets

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool

from usage_limits import COOLDOWN, QUOTA, UsageLimitError

MIGRATIONS = Path(__file__).with_name("migrations")
BEFORE = {"questions": 120, "trips": 28, "since": "2026-10-18"}  # The Streamlit app's final public totals, read on 28 December 2026.
DUPLICATE = "This question has already been submitted."
SHARED_QUOTA = "Many guests on your connection have used the guide today. Sign in, or try again a little later."
MIGRATION_LOCK = 7_301_001  # Any fixed number: two starting processes never migrate at once.


def _json(value):
    """JSON for a jsonb column; Postgres rejects NUL characters, which model output could in theory contain."""
    if isinstance(value, str):
        return value.replace("\x00", "")
    if isinstance(value, dict):
        return {key: _json(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json(item) for item in value]
    return value


class Store:
    def __init__(self, url, *, max_size=8):
        self.pool = ConnectionPool(url, min_size=1, max_size=max_size, open=False, timeout=10,
                                   check=ConnectionPool.check_connection, kwargs={"row_factory": dict_row})

    def open(self):
        self.pool.open(wait=True, timeout=15)
        self.migrate()

    def close(self):
        self.pool.close()

    def migrate(self):
        with self.pool.connection() as db:
            db.execute("SELECT pg_advisory_xact_lock(%s)", (MIGRATION_LOCK,))
            db.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())")
            done = {row["name"] for row in db.execute("SELECT name FROM schema_migrations")}
            for path in sorted(MIGRATIONS.glob("*.sql")):
                if path.name not in done:
                    db.execute(path.read_text(encoding="utf-8"))
                    db.execute("INSERT INTO schema_migrations (name) VALUES (%s)", (path.name,))

    def _one(self, sql, values=()):
        with self.pool.connection() as db:
            return db.execute(sql, values).fetchone()

    def _all(self, sql, values=()):
        with self.pool.connection() as db:
            return db.execute(sql, values).fetchall()

    def ping(self):
        return self._one("SELECT 1 AS ok")["ok"] == 1

    # ---------- limits ----------
    def claim(self, request_id, subject, action, *, limit, window_seconds, cooldown_seconds, address=None, address_limit=0):
        """Count one request against a person's allowance, or raise with the message to show them.

        address (a hash, guests only) also counts everyone at one internet address, so clearing cookies does not
        give an unlimited allowance.
        """
        with self.pool.connection() as db:
            db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (subject,))  # One claim per person at a time.
            if db.execute("SELECT 1 FROM requests WHERE id = %s", (request_id,)).fetchone():
                raise UsageLimitError(DUPLICATE)
            row = db.execute(
                "SELECT count(*) FILTER (WHERE action = %(action)s) AS used, "
                "extract(epoch FROM now() - max(created_at)) AS idle FROM requests "
                "WHERE subject = %(subject)s AND created_at > now() - make_interval(secs => %(window)s)",
                {"action": action, "subject": subject, "window": max(window_seconds, cooldown_seconds)}).fetchone()
            if row["used"] >= limit:
                raise UsageLimitError(QUOTA)
            if row["idle"] is not None and row["idle"] < cooldown_seconds:
                raise UsageLimitError(COOLDOWN)
            if address:
                db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 1))", (address,))
                db.execute("UPDATE requests SET address_hash = NULL WHERE address_hash IS NOT NULL AND created_at < now() - interval '1 day'")
                shared = db.execute("SELECT count(*) AS n FROM requests WHERE address_hash = %s AND created_at > now() - make_interval(secs => %s)",
                                    (address, window_seconds)).fetchone()["n"]
                if shared >= address_limit:
                    raise UsageLimitError(SHARED_QUOTA)
            db.execute("INSERT INTO requests (id, subject, action, address_hash) VALUES (%s, %s, %s, %s)",
                       (request_id, subject, action, address))

    def release(self, request_id):
        """Give the allowance back when the service was busy and nothing ran."""
        with self.pool.connection() as db:
            db.execute("DELETE FROM requests WHERE id = %s AND outcome IS NULL", (request_id,))

    def finish(self, request_id, outcome, total_ms, providers, counted=False):
        with self.pool.connection() as db:
            db.execute("UPDATE requests SET outcome = %s, total_ms = %s, providers = %s, counted = %s WHERE id = %s",
                       (outcome, total_ms, list(providers), counted, request_id))

    # ---------- numbers ----------
    def totals(self):
        """Usable answers and plans since the first Streamlit version, and confirmed sign-ups, for everyone to see."""
        now = {r["action"]: r["n"] for r in self._all("SELECT action, count(*) AS n FROM requests WHERE counted GROUP BY action")}
        return {"questions": BEFORE["questions"] + now.get("chat", 0), "trips": BEFORE["trips"] + now.get("trip_plan", 0),
                "signups": self._one("SELECT coalesce(sum(people), 0)::int AS n FROM signups")["n"], "since": BEFORE["since"]}

    def numbers(self, days=30):
        """For the owner: what happened each day in Pakistan. Counts only, nothing anyone wrote and nobody's identity."""
        daily = self._all("""
            WITH d AS (SELECT generate_series((now() AT TIME ZONE 'Asia/Karachi')::date - %(back)s, (now() AT TIME ZONE 'Asia/Karachi')::date, '1 day')::date AS day),
                 r AS (SELECT (created_at AT TIME ZONE 'Asia/Karachi')::date AS day, * FROM requests WHERE created_at > now() - make_interval(days => %(back)s + 2))
            SELECT d.day::text AS day, count(r.id) FILTER (WHERE counted AND action = 'chat') AS questions,
                   count(r.id) FILTER (WHERE counted AND action = 'trip_plan') AS trips,
                   count(r.id) FILTER (WHERE outcome = 'failed') AS failed, count(r.id) FILTER (WHERE outcome = 'limited') AS busy,
                   count(DISTINCT r.subject) FILTER (WHERE r.subject <> 'deleted') AS people,
                   (SELECT coalesce(sum(people), 0) FROM signups s WHERE s.day = d.day)::int AS signups
            FROM d LEFT JOIN r USING (day) GROUP BY d.day ORDER BY d.day""", {"back": days - 1})
        methods = {r["method"]: r["n"] for r in self._all("SELECT method, sum(people)::int AS n FROM signups GROUP BY method")}
        ratings = {r["rating"]: r["n"] for r in self._all("SELECT rating, count(*) AS n FROM feedback GROUP BY rating")}
        speed = {r["action"]: r["seconds"] for r in self._all(
            "SELECT action, round(percentile_cont(0.5) WITHIN GROUP (ORDER BY total_ms)::numeric / 1000, 1)::float AS seconds "
            "FROM requests WHERE counted AND total_ms IS NOT NULL AND created_at > now() - interval '30 days' GROUP BY action")}
        invites = {}
        for r in self._all("SELECT moment, step, sum(times)::int AS n FROM invites WHERE day > (now() AT TIME ZONE 'Asia/Karachi')::date - %s GROUP BY moment, step", (days,)):
            invites.setdefault(r["moment"], {})[r["step"]] = r["n"]
        events = {r["event"]: r["n"] for r in self._all("SELECT event, sum(times)::int AS n FROM passport_counts GROUP BY event")}
        passports = self._one("SELECT (SELECT count(DISTINCT subject) FROM visits) AS people, (SELECT count(*) FROM visits) AS places, (SELECT count(DISTINCT subject) FROM wishes) AS wishing, (SELECT count(*) FROM passports WHERE link IS NOT NULL) AS links, (SELECT count(*) FROM crews) AS crews, (SELECT count(*) FROM crew_members) AS seats, (SELECT count(*) FROM trip_pages) AS pages, (SELECT count(*) FROM trip_photos WHERE photo IS NOT NULL) AS photos, (SELECT coalesce(sum(length(photo)), 0) / 1000000 FROM trip_photos)::int AS megabytes")
        accounts = self._all('SELECT count(*) AS n FROM auth_users WHERE "emailVerified"')[0]["n"]
        return {"totals": self.totals(), "accounts": accounts, "signups": {"google": methods.get("google", 0), "email": methods.get("email", 0)},
                "invites": invites, "passport": {**passports, "events": events}, "ratings": {"up": ratings.get("up", 0), "down": ratings.get("down", 0)},
                "typical_seconds": {"questions": speed.get("chat"), "trips": speed.get("trip_plan")}, "days": daily}

    def used(self, subject, window_seconds):
        rows = self._all("SELECT action, count(*) AS n FROM requests WHERE subject = %s "
                         "AND created_at > now() - make_interval(secs => %s) GROUP BY action", (subject, window_seconds))
        return {row["action"]: row["n"] for row in rows}

    def opens_at(self, subject, action, limit, window_seconds):
        """When someone who has used everything may ask again: a window after the oldest request that still counts against them."""
        rows = self._all("SELECT created_at + make_interval(secs => %s) AS at FROM requests WHERE subject = %s AND action = %s "
                         "ORDER BY created_at DESC OFFSET %s LIMIT 1", (window_seconds, subject, action, limit - 1))
        return rows[0]["at"].isoformat() if rows else None

    def provider_calls(self, day):
        return {row["kind"]: row["calls"] for row in self._all("SELECT kind, calls FROM provider_calls WHERE day = %s", (day,))}

    def add_provider_call(self, day, kind):
        with self.pool.connection() as db:
            db.execute("INSERT INTO provider_calls (day, kind, calls) VALUES (%s, %s, 1) "
                       "ON CONFLICT (day, kind) DO UPDATE SET calls = provider_calls.calls + 1", (day, kind))

    # ---------- conversations ----------
    def owns_conversation(self, subject, conversation_id):
        return self._one("SELECT 1 FROM conversations WHERE id = %s AND subject = %s", (conversation_id, subject)) is not None

    def turns(self, subject, conversation_id):
        return self._all("SELECT t.id, t.turn, t.created_at, f.rating, f.reason FROM turns t "
                         "JOIN conversations c ON c.id = t.conversation_id LEFT JOIN feedback f ON f.turn_id = t.id "
                         "WHERE c.id = %s AND c.subject = %s ORDER BY t.position", (conversation_id, subject))

    def turn(self, subject, turn_id):
        return self._one("SELECT t.id, t.conversation_id, t.turn, t.created_at, f.rating, f.reason FROM turns t "
                         "JOIN conversations c ON c.id = t.conversation_id LEFT JOIN feedback f ON f.turn_id = t.id "
                         "WHERE t.id = %s AND c.subject = %s", (turn_id, subject))

    def save_turn(self, subject, conversation_id, turn_id, turn):
        """Append an answered question; the first one creates its conversation."""
        title = " ".join(turn["question"].split())[:80]
        with self.pool.connection() as db:
            db.execute("INSERT INTO conversations (id, subject, title) VALUES (%s, %s, %s) ON CONFLICT (id) DO NOTHING",
                       (conversation_id, subject, _json(title)))
            # The row lock orders two answers finishing at once; the subject check keeps a guessed ID out.
            owner = db.execute("UPDATE conversations SET updated_at = now() WHERE id = %s AND subject = %s RETURNING id",
                               (conversation_id, subject)).fetchone()
            if owner is None:
                raise PermissionError("The conversation belongs to someone else.")
            db.execute("INSERT INTO turns (id, conversation_id, position, turn) SELECT %s, %s, "
                       "coalesce(max(position), 0) + 1, %s FROM turns WHERE conversation_id = %s",
                       (turn_id, conversation_id, Jsonb(_json(turn)), conversation_id))

    def conversations(self, subject):
        return self._all("SELECT id, title, created_at, updated_at FROM conversations WHERE subject = %s "
                         "ORDER BY updated_at DESC LIMIT 1000", (subject,))

    def delete_conversation(self, subject, conversation_id):
        return self._one("DELETE FROM conversations WHERE id = %s AND subject = %s RETURNING id", (conversation_id, subject)) is not None

    # ---------- trips ----------
    def save_trip(self, subject, trip_id, plan):
        with self.pool.connection() as db:
            db.execute("INSERT INTO trips (id, subject, plan) VALUES (%s, %s, %s)", (trip_id, subject, Jsonb(_json(plan))))

    def trip(self, subject, trip_id):
        return self._one("SELECT id, plan, created_at FROM trips WHERE id = %s AND subject = %s", (trip_id, subject))

    def trips(self, subject):
        return self._all("SELECT id, plan->'preferences' AS preferences, plan->>'status' AS status, "
                         "plan->>'start_date' AS start_date, created_at FROM trips WHERE subject = %s "
                         "ORDER BY created_at DESC LIMIT 1000", (subject,))

    def delete_trip(self, subject, trip_id):
        return self._one("DELETE FROM trips WHERE id = %s AND subject = %s RETURNING id", (trip_id, subject)) is not None

    # ---------- the passport ----------
    def passport(self, subject):
        """Where someone has been, what they wish to see in which year, the painted traveler who stands for them, the badges they claim and their public link."""
        wishes = {}
        for row in self._all("SELECT year, place FROM wishes WHERE subject = %s ORDER BY year, position", (subject,)):
            wishes.setdefault(str(row["year"]), []).append(row["place"])
        own = self._one("SELECT person, link, link_name FROM passports WHERE subject = %s", (subject,)) or {}
        return {"visits": {row["place"]: row["seen_on"] for row in self._all("SELECT place, seen_on FROM visits WHERE subject = %s ORDER BY created_at, place", (subject,))},
                "wishes": wishes, "person": own.get("person"), "link": {"id": own["link"], "name": own["link_name"]} if own.get("link") else None,
                "claims": [row["badge"] for row in self._all("SELECT badge FROM badge_claims WHERE subject = %s ORDER BY badge", (subject,))]}

    def public_passport(self, link):
        """What anyone with the link may know. Not whose it is: only the name they chose to show."""
        owner = self._one("SELECT subject, person, link_name FROM passports WHERE link = %s", (link,))
        if not owner:
            return None
        whole = self.passport(owner["subject"])
        return {"name": owner["link_name"], "person": owner["person"], "visits": whole["visits"], "claims": whole["claims"]}

    def link_passport(self, subject, name):
        """Gives a passport its public address, or a new name on the one it has. No name takes the address back."""
        with self.pool.connection() as db:
            if name is None:
                db.execute("UPDATE passports SET link = NULL, link_name = NULL WHERE subject = %s", (subject,))
            else:
                db.execute("INSERT INTO passports (subject, link, link_name) VALUES (%s, %s, %s) ON CONFLICT (subject) DO UPDATE "
                           "SET link = coalesce(passports.link, excluded.link), link_name = excluded.link_name", (subject, secrets.token_urlsafe(9), _json(name)))
        return self.passport(subject)

    def change_passport(self, subject, *, add=(), remove=(), wishes=None, person=None, claims=None, most=400):
        """`add` is {place: when}; a place added again keeps its month unless a new one is given, and "" clears it. `wishes` is {year: places}; `claims` is {badge: whether}."""
        with self.pool.connection() as db:
            db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 2))", (subject,))  # Two open tabs take turns.
            if remove:
                db.execute("DELETE FROM visits WHERE subject = %s AND place = ANY(%s)", (subject, list(remove)))
            room = most - db.execute("SELECT count(*) AS n FROM visits WHERE subject = %s", (subject,)).fetchone()["n"]
            with db.cursor() as cursor:
                cursor.executemany("INSERT INTO visits (subject, place, seen_on) VALUES (%s, %s, %s) ON CONFLICT (subject, place) "
                                   "DO UPDATE SET seen_on = coalesce(excluded.seen_on, visits.seen_on)", [(subject, place, when or None) for place, when in list(dict(add).items())[:max(0, room)]])
                cursor.executemany("UPDATE visits SET seen_on = NULL WHERE subject = %s AND place = %s", [(subject, place) for place, when in dict(add).items() if when == ""])
                cursor.executemany("INSERT INTO badge_claims (subject, badge) VALUES (%s, %s) ON CONFLICT DO NOTHING", [(subject, badge) for badge, on in (claims or {}).items() if on])
                cursor.executemany("DELETE FROM badge_claims WHERE subject = %s AND badge = %s", [(subject, badge) for badge, on in (claims or {}).items() if not on])
                for year, places in (wishes or {}).items():
                    cursor.execute("DELETE FROM wishes WHERE subject = %s AND year = %s", (subject, year))
                    cursor.executemany("INSERT INTO wishes (subject, year, place, position) VALUES (%s, %s, %s, %s)", [(subject, year, place, i) for i, place in enumerate(dict.fromkeys(places))])
            if person:
                db.execute("INSERT INTO passports (subject, person) VALUES (%s, %s) ON CONFLICT (subject) DO UPDATE SET person = excluded.person", (subject, person))
        return self.passport(subject)

    # ---------- the crew truck ----------
    def crew(self, subject, crew_id):
        """A truck as anyone with its address sees it, and which seat is theirs. Never whose accounts they are."""
        row = self._one("SELECT id, subject, name, place, seen_on, night FROM crews WHERE id = %s", (crew_id,))
        if not row:
            return None
        seats = self._all("SELECT seat, subject, name, person, left(md5(face), 8) AS face FROM crew_members WHERE crew = %s ORDER BY seat", (crew_id,))
        painted = self._one("SELECT count(DISTINCT place) AS n FROM visits WHERE subject IN (SELECT subject FROM crew_members WHERE crew = %s)", (crew_id,))["n"]
        return {"id": row["id"], "name": row["name"], "place": row["place"], "when": row["seen_on"], "night": row["night"], "owner": row["subject"] == subject,
                "mine": next((s["seat"] for s in seats if s["subject"] == subject), None), "painted": painted if len(seats) > 1 else 0,
                "seats": [{"seat": s["seat"], "name": s["name"], "person": s["person"], "face": s["face"]} for s in seats]}

    def crews(self, subject):
        return self._all("SELECT c.id, c.name, c.place, c.seen_on AS when, c.subject = %(me)s AS owner, count(m.seat)::int AS seats FROM crews c LEFT JOIN crew_members m ON m.crew = c.id "
                         "WHERE c.subject = %(me)s OR c.id IN (SELECT crew FROM crew_members WHERE subject = %(me)s) GROUP BY c.id ORDER BY c.created_at DESC", {"me": subject})

    def make_crew(self, subject, *, name, place, when, night, called, person, most=20):
        """A new truck, with whoever made it in the first window. None when they look after too many already."""
        crew_id = secrets.token_urlsafe(9)
        with self.pool.connection() as db:
            db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 3))", (subject,))
            if db.execute("SELECT count(*) AS n FROM crews WHERE subject = %s", (subject,)).fetchone()["n"] >= most:
                return None
            db.execute("INSERT INTO crews (id, subject, name, place, seen_on, night) VALUES (%s, %s, %s, %s, %s, %s)", (crew_id, subject, _json(name), place, when, night))
            db.execute("INSERT INTO crew_members (crew, seat, subject, name, person) VALUES (%s, 1, %s, %s, %s)", (crew_id, subject, _json(called), person))
        return self.crew(subject, crew_id)

    def change_crew(self, subject, crew_id, *, name, place, when, night):
        return self._one("UPDATE crews SET name = %s, place = %s, seen_on = %s, night = %s WHERE id = %s AND subject = %s RETURNING id",
                         (_json(name), place, when, night, crew_id, subject)) is not None

    def delete_crew(self, subject, crew_id):
        return self._one("DELETE FROM crews WHERE id = %s AND subject = %s RETURNING id", (crew_id, subject)) is not None

    def sit(self, subject, crew_id, *, seat, called, person, face, keep_face):
        """Takes a seat, or changes the one they have. `seat` None is the first free one. Gives "gone", "full" or "taken" when it cannot be."""
        with self.pool.connection() as db:
            if not db.execute("SELECT 1 FROM crews WHERE id = %s FOR UPDATE", (crew_id,)).fetchone():  # Two friends tapping one window take turns.
                return "gone"
            taken = {r["seat"]: r["subject"] for r in db.execute("SELECT seat, subject FROM crew_members WHERE crew = %s", (crew_id,))}
            mine = next((n for n, who in taken.items() if who == subject), None)
            free = [n for n in range(1, 7) if n not in taken]
            to = seat or mine or (free[0] if free else None)
            if to is None:
                return "full"
            if taken.get(to, subject) != subject:
                return "taken"
            if mine:
                db.execute("UPDATE crew_members SET seat = %s, name = %s, person = %s, face = CASE WHEN %s THEN face ELSE %s END WHERE crew = %s AND subject = %s",
                           (to, _json(called), person, keep_face, face, crew_id, subject))
            else:
                db.execute("INSERT INTO crew_members (crew, seat, subject, name, person, face) VALUES (%s, %s, %s, %s, %s, %s)", (crew_id, to, subject, _json(called), person, face))
        return None

    def leave(self, subject, crew_id, seat):
        """Empties a seat: one's own, or any for whoever looks after the truck. When they get off themselves, the truck passes to the next friend, or goes."""
        with self.pool.connection() as db:
            crew = db.execute("SELECT subject FROM crews WHERE id = %s FOR UPDATE", (crew_id,)).fetchone()
            row = db.execute("SELECT subject FROM crew_members WHERE crew = %s AND seat = %s", (crew_id, seat)).fetchone()
            if not crew or not row or subject not in (crew["subject"], row["subject"]):
                return False
            db.execute("DELETE FROM crew_members WHERE crew = %s AND seat = %s", (crew_id, seat))
            if row["subject"] == crew["subject"]:
                self._pass_on(db, [crew_id])
        return True

    @staticmethod
    def _pass_on(db, crew_ids):
        """Gives trucks without their owner aboard to whoever sat down first. An empty one goes."""
        for crew_id in crew_ids:
            heir = db.execute("SELECT subject FROM crew_members WHERE crew = %s ORDER BY sat_at, seat LIMIT 1", (crew_id,)).fetchone()
            if heir:
                db.execute("UPDATE crews SET subject = %s WHERE id = %s", (heir["subject"], crew_id))
            else:
                db.execute("DELETE FROM crews WHERE id = %s", (crew_id,))

    def face(self, crew_id, seat):
        row = self._one("SELECT face FROM crew_members WHERE crew = %s AND seat = %s AND face IS NOT NULL", (crew_id, seat))
        return row and bytes(row["face"])

    # ---------- trip pages ----------
    def page(self, subject, address):
        """A trip page by its own id for its owner, or by its link for anyone. Whoever comes by the link sees what friends see."""
        row = self._one("SELECT id, subject, title, called, seen_on, km, link FROM trip_pages WHERE (id = %s AND subject = %s) OR link = %s", (address, subject, address))
        if not row:
            return None
        owner = row["subject"] == subject
        return {"title": row["title"], "called": row["called"], "when": row["seen_on"], "km": row["km"], "owner": owner, **({"id": row["id"], "link": row["link"]} if owner else {}),
                "items": self._all("SELECT id, place, caption, photo IS NOT NULL AS photo FROM trip_photos WHERE page = %s ORDER BY position", (row["id"],))}

    def pages(self, subject):
        return self._all("SELECT p.id, p.title, p.seen_on AS when, p.link IS NOT NULL AS linked, array_agg(t.place ORDER BY t.position) AS places FROM trip_pages p "
                         "JOIN trip_photos t ON t.page = p.id WHERE p.subject = %s GROUP BY p.id ORDER BY p.created_at DESC", (subject,))

    def save_page(self, subject, page_id, *, title, called, when, km, items, most=12, space=1_500_000_000):
        """Writes a whole page, a new one when `page_id` is None. Each item is {id, place, caption, photo, keep}: `keep` holds on to the photo it
        already has. Gives its id, or "gone", "full" (too many pages) or "space" when it cannot be."""
        with self.pool.connection() as db:
            db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 4))", (subject,))  # Two open tabs take turns.
            if any(item["photo"] for item in items) and db.execute("SELECT pg_total_relation_size('trip_photos') AS n").fetchone()["n"] > space:
                return "space"  # The disk is shared with everything else here.
            if page_id is None:
                if db.execute("SELECT count(*) AS n FROM trip_pages WHERE subject = %s", (subject,)).fetchone()["n"] >= most:
                    return "full"
                page_id = secrets.token_urlsafe(9)
                db.execute("INSERT INTO trip_pages (id, subject, title, called, seen_on, km) VALUES (%s, %s, %s, %s, %s, %s)", (page_id, subject, _json(title), _json(called), when, km))
            elif not db.execute("UPDATE trip_pages SET title = %s, called = %s, seen_on = %s, km = %s WHERE id = %s AND subject = %s RETURNING id", (_json(title), _json(called), when, km, page_id, subject)).fetchone():
                return "gone"
            kept = []
            for position, item in enumerate(items):
                known = item["id"] not in kept and db.execute("SELECT photo IS NOT NULL AS photo FROM trip_photos WHERE id = %s AND page = %s", (item["id"], page_id)).fetchone()
                if known and not item["photo"] and known["photo"] == item["keep"]:
                    db.execute("UPDATE trip_photos SET position = %s, place = %s, caption = %s WHERE id = %s", (position, item["place"], _json(item["caption"]), item["id"]))
                    kept.append(item["id"])
                else:  # A new photo, or none any more: a new row with a new address.
                    kept.append(secrets.token_urlsafe(9))
                    db.execute("INSERT INTO trip_photos (id, page, position, place, caption, photo) VALUES (%s, %s, %s, %s, %s, %s)", (kept[-1], page_id, position, item["place"], _json(item["caption"]), item["photo"]))
            db.execute("DELETE FROM trip_photos WHERE page = %s AND NOT id = ANY(%s)", (page_id, kept))
        return page_id

    def link_page(self, subject, page_id, on):
        """Gives a page an address for friends, or takes it back. A new one is never the old one."""
        return self._one("UPDATE trip_pages SET link = CASE WHEN %s THEN coalesce(link, %s) END WHERE id = %s AND subject = %s RETURNING id", (on, secrets.token_urlsafe(9), page_id, subject)) is not None

    def delete_page(self, subject, page_id):
        return self._one("DELETE FROM trip_pages WHERE id = %s AND subject = %s RETURNING id", (page_id, subject)) is not None

    def page_photo(self, subject, address, photo_id):
        row = self._one("SELECT t.photo FROM trip_photos t JOIN trip_pages p ON p.id = t.page WHERE ((p.id = %s AND p.subject = %s) OR p.link = %s) AND t.id = %s AND t.photo IS NOT NULL", (address, subject, address, photo_id))
        return row and bytes(row["photo"])

    # ---------- feedback and account data ----------
    def rate(self, turn_id, rating, reason, flags):
        with self.pool.connection() as db:
            if not rating:
                db.execute("DELETE FROM feedback WHERE turn_id = %s", (turn_id,))
                return
            db.execute("INSERT INTO feedback (turn_id, rating, reason, flags) VALUES (%s, %s, %s, %s) ON CONFLICT (turn_id) "
                       "DO UPDATE SET rating = excluded.rating, reason = excluded.reason", (turn_id, rating, reason, flags))

    def adopt(self, guest, user):
        """Move what someone did as a guest into the account they just signed in to. Places they ticked as a guest never came here: their browser sends them after joining."""
        with self.pool.connection() as db:
            moved = {table: db.execute(f"UPDATE {table} SET subject = %s WHERE subject = %s", (user, guest)).rowcount
                     for table in ("conversations", "trips", "requests")}
        return {"conversations": moved["conversations"], "trips": moved["trips"]}

    def delete_subject(self, subject):
        """Delete everything a person saved; their request rows stay for the totals, without whose they were."""
        with self.pool.connection() as db:
            db.execute("DELETE FROM conversations WHERE subject = %s", (subject,))
            for table in ("trips", "visits", "wishes", "passports", "badge_claims", "crew_members", "trip_pages"):
                db.execute(f"DELETE FROM {table} WHERE subject = %s", (subject,))
            self._pass_on(db, [row["id"] for row in db.execute("SELECT id FROM crews WHERE subject = %s", (subject,)).fetchall()])
            db.execute("UPDATE requests SET subject = 'deleted', address_hash = NULL WHERE subject = %s", (subject,))
