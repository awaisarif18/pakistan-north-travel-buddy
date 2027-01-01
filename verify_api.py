"""API checks against a real Postgres, with fake models and no paid or network calls.

    docker run -d --name north-api-test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=north_test -p 127.0.0.1:55432:5432 postgres:16-alpine
    python verify_api.py            # or set TEST_DATABASE_URL
Each run uses its own schema and drops it at the end.
"""

import os
os.environ.update(LIVE_DATA="off", LANGSMITH_TRACING="false", RETRIEVAL_MODE="dense")
from base64 import b64decode, b64encode
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
import re
import sys
from threading import Event
from unittest.mock import Mock, patch
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from langchain_core.documents import Document
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda
from langgraph.checkpoint.memory import InMemorySaver
import psycopg

from api.engine import Engine, allowances, site_policy
from api.main import app
from api.store import Store
from planner import build_planner
from usage_limits import BUSY, DAILY_LIMIT, Policy, UsageLimitError
from workflow import build_workflow, run_question

BASE = os.getenv("TEST_DATABASE_URL", "postgresql://postgres:test@127.0.0.1:55432/north_test")
KEY = "k" * 40
POLICY = dict(chat_requests=3, trip_requests=1, window_seconds=86400, cooldown_seconds=0, workflows_per_minute=1000, generation_calls_per_minute=1000,
              embedding_calls_per_minute=1000, generation_calls_per_day=1000, embedding_calls_per_day=1000, concurrent_workflows=4)
TRIP = {"departure": "Gilgit", "destination": "Hunza", "days": 2, "transport": "Car", "budget": "Budget", "interests": ["Nature"]}


def part(text, *sources):
    return {"text": text, "sources": list(sources)}


def fakes():
    """A retriever over two pages and a model that answers from them; hold/fail let a test pause or break a run."""
    control = {"hold": None, "fail": None, "contexts": [], "started": Event()}

    def retrieve(query):
        return [Document(id=f"doc-{page}", page_content=f"Evidence {page} about {query[:40]}",
                         metadata={"source": "guide.pdf", "page_start": page, "page_end": page}) for page in (20, 37)]

    def structured(schema, **options):
        def respond(prompt):
            context = json.loads(prompt.messages[-1].content)
            control["contexts"].append(context)
            control["started"].set()
            if control["hold"]:
                assert control["hold"].wait(20)
            if control["fail"]:
                raise control["fail"]
            if "standalone_query" in schema["properties"]:
                payload = {"standalone_query": f"{context['question']} Destination: {context['recent_exchanges'][-1]['question']}"}
            elif "days" in schema["properties"]:
                payload = {"status": "complete", "overview": [part("Go north.", "S1")], "limitations": [], "destination_options": [],
                           "transport_alternatives": [], "guidance": [{"topic": "Safety", "paragraphs": [part("Carry your CNIC.", "S2")]}],
                           "days": [{"day": n, "title": t, "activities": [part("Take the road.", "S1", "S2")]}
                                    for n, t in ((1, "Gilgit to Karimabad"), (2, "Karimabad to Gilgit"))]}
            else:
                payload = {"answerable": True, "paragraphs": [part("June is best.", "S1"), part("Carry $15 cash.", "S1", "S2")]}
            return {"raw": AIMessage(content="", response_metadata={"finish_reason": "STOP"}), "parsed": payload, "parsing_error": None}
        return RunnableLambda(respond)
    chat = Mock()
    chat.with_structured_output.side_effect = structured
    return RunnableLambda(retrieve), chat, control


@contextmanager
def service(url, **policy):
    retriever, chat, control = fakes()
    def make(store):
        return Engine(store, chat_graph=build_workflow(retriever, chat, chat), trip_graph=build_planner(retriever, chat),
                      policy=Policy(**{**POLICY, **policy}))
    with patch.dict(os.environ, {"DATABASE_URL": url, "INTERNAL_API_KEY": KEY}), patch.object(app.state, "make_engine", make):
        with TestClient(app) as client:
            yield client, control


def who(name, kind="user"):
    return {"X-Internal-Key": KEY, "X-Subject": f"{kind}:{name}"}


def events(response):
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/event-stream"), response.text
    blocks = [b for b in response.text.split("\n\n") if b.startswith("event:")]
    return [(b.split("\n")[0][7:], json.loads(b.split("\ndata: ", 1)[1])) for b in blocks]


def ask(client, person, question="Best season for Skardu?", **body):
    return client.post("/v1/chat", headers=person, json={"question": question, **body})


def error(response, status, code):
    assert response.status_code == status and response.json()["error"]["code"] == code, (response.status_code, response.text)


def access(url):
    with service(url) as (client, _):
        assert client.get("/health").json() == {"status": "ok"}
        error(client.get("/v1/usage"), 401, "unauthorized")
        error(client.get("/v1/usage", headers={**who("a"), "X-Internal-Key": "wrong"}), 401, "unauthorized")
        for bad in ("", "admin:1", "user:", "user:a b", "user:" + "x" * 65):
            error(client.get("/v1/usage", headers={**who("a"), "X-Subject": bad}), 400, "invalid")
        assert client.get("/docs").status_code == client.get("/openapi.json").status_code == 404
        config = client.get("/v1/config", headers=who("a")).json()
        assert "Skardu" in config["trip"]["places"] and config["trip"]["max_days"] == 10 and len(config["examples"]) == 6
        for path in sorted({r.path for r in app.routes if getattr(r, "path", "").startswith("/v1")}):  # No open route.
            path = re.sub(r"\{kind\}", "md", re.sub(r"\{\w+_id\}", str(uuid4()), path))
            for method in ("GET", "POST", "DELETE"):
                assert client.request(method, path).status_code in (401, 405), path
    for missing in ({"DATABASE_URL": ""}, {"INTERNAL_API_KEY": "short"}):
        with patch.dict(os.environ, {"DATABASE_URL": url, "INTERNAL_API_KEY": KEY, **missing}):
            try:
                with TestClient(app):
                    raise AssertionError("started without its settings")
            except RuntimeError:
                pass


def conversation(url):
    with service(url) as (client, control):
        me, other = who("alice"), who("bob")
        first = events(ask(client, me))
        assert [name for name, _ in first][-1] == "answer" and first[0][0] == "step" and first[0][1]["label"].startswith("Understanding")
        answer = first[-1][1]
        turn, thread = answer["turn"], answer["conversation_id"]
        assert turn["answer"]["text"] == "June is best. [^1]\n\nCarry $15 cash. [^1] [^2]", turn["answer"]["text"]
        assert turn["answer"]["citations"] == ["PDF page 20", "PDF page 37"]
        assert [(p["label"], p["cited"], p["number"]) for p in turn["passages"]] == [("PDF page 20", True, 1), ("PDF page 37", True, 2)]
        # The follow-up sees the stored first turn, and nothing from anyone else.
        control["contexts"].clear()
        second = events(ask(client, me, "How long does the trek take?", conversation_id=thread))[-1][1]
        assert second["conversation_id"] == thread
        rewrite = control["contexts"][0]
        assert [e["question"] for e in rewrite["recent_exchanges"]] == ["Best season for Skardu?"]
        saved = client.get(f"/v1/conversations/{thread}", headers=me).json()
        assert [t["question"] for t in saved["turns"]] == ["Best season for Skardu?", "How long does the trek take?"]
        assert {k: v for k, v in saved["turns"][0].items() if k != "created_at"} == {k: v for k, v in turn.items() if k != "created_at"}
        assert client.get("/v1/conversations", headers=me).json()["conversations"][0]["title"] == "Best season for Skardu?"
        # Another person cannot read, extend, rate or delete it.
        assert client.get("/v1/conversations", headers=other).json() == {"conversations": []}
        error(client.get(f"/v1/conversations/{thread}", headers=other), 404, "not_found")
        error(ask(client, other, conversation_id=thread), 404, "not_found")
        error(client.post("/v1/feedback", headers=other, json={"turn_id": turn["id"], "rating": "up"}), 404, "not_found")
        error(client.delete(f"/v1/conversations/{thread}", headers=other), 404, "not_found")
        # Ratings can be set, changed and withdrawn.
        for rating, reason, expected in (("down", "missing", {"rating": "down", "reason": "missing"}), ("up", "missing", {"rating": "up", "reason": ""}), ("", "", None)):
            assert client.post("/v1/feedback", headers=me, json={"turn_id": turn["id"], "rating": rating, "reason": reason}).status_code == 204
            assert client.get(f"/v1/conversations/{thread}", headers=me).json()["turns"][0]["feedback"] == expected
        error(client.post("/v1/feedback", headers=me, json={"turn_id": turn["id"], "rating": "meh"}), 422, "invalid")
        assert client.delete(f"/v1/conversations/{thread}", headers=me).status_code == 204
        error(client.get(f"/v1/conversations/{thread}", headers=me), 404, "not_found")


def limits(url):
    with service(url) as (client, control):
        me = who("guest1", "guest")
        assert client.get("/v1/usage", headers=me).json()["chat"] == {"limit": 3, "remaining": 3, "next_at": None}
        assert client.get("/v1/usage", headers=who("signed")).json()["chat"]["limit"] == 10
        request_id = str(uuid4())
        first = events(ask(client, me, request_id=request_id))[-1][1]
        runs = len(control["contexts"])
        again = events(ask(client, me, request_id=request_id))  # A resend after a dropped connection: saved answer, no charge.
        assert [n for n, _ in again] == ["answer"] and again[0][1]["turn"]["answer"] == first["turn"]["answer"] and len(control["contexts"]) == runs
        assert client.get("/v1/usage", headers=me).json()["chat"]["remaining"] == 2
        error(ask(client, who("thief"), request_id=request_id), 409, "duplicate")
        events(ask(client, me)); events(ask(client, me))
        error(ask(client, me), 429, "quota")
        usage = client.get("/v1/usage", headers=me).json()
        opens = datetime.fromisoformat(usage["chat"].pop("next_at")) - datetime.now(timezone.utc)
        assert usage == {"window_seconds": 86400, "chat": {"limit": 3, "remaining": 0}, "trip_plan": {"limit": 1, "remaining": 1, "next_at": None}}
        assert timedelta(hours=23, minutes=58) < opens < timedelta(hours=24)
        with app.state.store.pool.connection() as db:  # The day rolls: 23 hours on it is still closed, a day on it is open.
            db.execute("UPDATE requests SET created_at = created_at - interval '23 hours'")
            assert client.get("/v1/usage", headers=me).json()["chat"]["remaining"] == 0
        with app.state.store.pool.connection() as db:
            db.execute("UPDATE requests SET created_at = created_at + interval '23 hours'")
        # Refused questions cost nothing.
        fresh = who("fresh")
        error(ask(client, fresh, "x" * 701), 422, "invalid")
        error(ask(client, fresh, "   "), 422, "invalid")
        error(ask(client, fresh, ""), 422, "invalid")
        error(client.post("/v1/chat", headers=fresh, json={"question": "a", "admin": True}), 422, "invalid")
        assert client.get("/v1/usage", headers=fresh).json()["chat"]["remaining"] == 10
        # Failures are generic to the reader and recorded.
        control["fail"] = RuntimeError("secret provider detail")
        failed = events(ask(client, fresh))
        assert failed[-1] == ("error", {"code": "failed", "message": "The answer could not be completed. Please try again later."})
        assert client.get("/v1/conversations", headers=fresh).json() == {"conversations": []}  # No empty conversation left.
        control["fail"] = None
        store = app.state.store
        assert {r["outcome"] for r in store._all("SELECT outcome FROM requests WHERE subject = 'user:fresh'")} == {"failed"}
        ok = store._one("SELECT outcome, total_ms, providers FROM requests WHERE subject = 'guest:guest1' LIMIT 1")
        assert ok["outcome"] == "ok" and ok["total_ms"] >= 0 and ok["providers"] == ["gemini"]
    with service(url, cooldown_seconds=30) as (client, _):
        assert client.get("/v1/usage", headers=me).json()["chat"]["remaining"] == 0  # A restart does not reset it.
        events(ask(client, who("quick")))
        error(ask(client, who("quick")), 429, "cooldown")


def accounts(url):
    """Signing in brings a guest's things along; one internet address cannot reset its allowance with new cookies."""
    with patch.dict(os.environ):  # What the live site promises (web/lib/allowance.ts), with nothing set.
        for name in ("CHAT_REQUESTS_PER_WINDOW", "TRIP_REQUESTS_PER_WINDOW", "USER_CHAT_REQUESTS_PER_WINDOW", "USER_TRIP_REQUESTS_PER_WINDOW", "USAGE_WINDOW_SECONDS"):
            os.environ.pop(name, None)
        assert site_policy().window_seconds == 24 * 3600
        assert allowances(site_policy()) == {"guest": {"chat": 3, "trip_plan": 1}, "user": {"chat": 10, "trip_plan": 3}}
    with service(url) as (client, _):
        guest_id, user, other = str(uuid4()), who("anna"), who("ben")
        guest = who(guest_id, "guest")
        thread = events(ask(client, guest))[-1][1]["conversation_id"]
        trip = events(client.post("/v1/trips", headers=guest, json=TRIP))[-1][1]["id"]
        error(client.post("/v1/claim", headers=guest, json={"guest_id": guest_id}), 403, "forbidden")
        error(client.post("/v1/claim", headers=user, json={"guest_id": "user:ben"}), 422, "invalid")
        assert client.post("/v1/claim", headers=user, json={"guest_id": guest_id}).json() == {"conversations": 1, "trips": 1}
        assert client.get(f"/v1/conversations/{thread}", headers=user).status_code == client.get(f"/v1/trips/{trip}", headers=user).status_code == 200
        error(client.get(f"/v1/conversations/{thread}", headers=guest), 404, "not_found")
        assert client.post("/v1/claim", headers=other, json={"guest_id": guest_id}).json() == {"conversations": 0, "trips": 0}  # Already taken.
        assert client.get("/v1/usage", headers=user).json()["chat"] == {"limit": 10, "remaining": 9, "next_at": None}
        assert events(ask(client, user, "How long does it take?", conversation_id=thread))[-1][1]["conversation_id"] == thread
    with patch.dict(os.environ, {"GUEST_REQUESTS_PER_ADDRESS": "2"}), service(url) as (client, _):
        at = lambda ip, name=None, kind="guest": {**who(name or str(uuid4()), kind), "X-Client-Ip": ip}
        for ip in ("203.0.113.5", "2001:db8:1:2::9"):
            events(ask(client, at(ip))); events(ask(client, at(ip)))
            error(ask(client, at(ip)), 429, "quota")
        error(ask(client, at("2001:db8:1:2:ffff::1")), 429, "quota")  # The same home or phone.
        events(ask(client, at("203.0.113.6"))); events(ask(client, at("2001:db8:1:3::9")))
        events(ask(client, at("203.0.113.5", "carl", "user")))  # Signed-in people are not held back by their neighbours.
        events(ask(client, at("not-an-address")))
        store = app.state.store
        rows = store._all("SELECT address_hash FROM requests WHERE address_hash IS NOT NULL")
        assert len(rows) == 6 and all(len(r["address_hash"]) == 64 for r in rows)
        with store.pool.connection() as db:
            db.execute("UPDATE requests SET created_at = now() - interval '25 hours' WHERE address_hash IS NOT NULL")
        events(ask(client, at("203.0.113.5")))
        assert len(store._all("SELECT 1 FROM requests WHERE address_hash IS NOT NULL")) == 1  # Forgotten after a day.


def passport(url):
    """A passport belongs to an account, merges what its owner's browser kept, and goes when the account goes."""
    with service(url) as (client, _):
        anna, ben = who("anna-of-hunza"), who("ben-of-swat")
        change = lambda who_, **body: client.post("/v1/passport", headers=who_, json=body)
        empty = {"visits": {}, "wishes": {}, "person": None, "link": None, "claims": []}
        error(client.get("/v1/passport", headers=who(str(uuid4()), "guest")), 403, "forbidden")
        error(change(who(str(uuid4()), "guest"), add={"passu": None}), 403, "forbidden")
        assert client.get("/v1/passport", headers=anna).json() == empty
        kept = change(anna, add={"passu": None, "deosai": "2024-07", "gilgit": "2023"}, wishes={"2027": ["khaplu", "hushe", "khaplu"]}, person=4).json()
        assert kept == {"visits": {"deosai": "2024-07", "gilgit": "2023", "passu": None}, "wishes": {"2027": ["khaplu", "hushe"]}, "person": 4, "link": None, "claims": []}
        kept = change(anna, add={"deosai": None, "passu": "2025-05"}, remove=["gilgit", "never-been"]).json()
        assert kept["visits"] == {"deosai": "2024-07", "passu": "2025-05"} and kept["person"] == 4  # Ticked again elsewhere: the month stays.
        assert change(anna, wishes={"2027": []}).json()["wishes"] == {}
        for bad in ({"add": {"Not a place": None}}, {"add": {"passu": "2024-13"}}, {"add": {"passu": "May"}}, {"wishes": {"2027": ["a1", "b1", "c1", "d1", "e1", "f1"]}}, {"wishes": {"1999": ["passu"]}}, {"person": 0}, {"rank": 5}, {"claims": {"king": True}}):
            error(change(anna, **bad), 422, "invalid")
        assert change(anna, add={"deosai": "", "passu": None}).json()["visits"] == {"deosai": None, "passu": "2025-05"}  # Only an empty month clears one.
        assert change(anna, claims={"alto": True}).json()["claims"] == ["alto"] and change(anna, claims={"alto": False}).json()["claims"] == []
        # A public page exists only while its owner wants it, and never says whose it is.
        link, guest = lambda who_, name: client.post("/v1/passport/link", headers=who_, json={"name": name}), who(str(uuid4()), "guest")
        error(link(guest, "Me"), 403, "forbidden")
        error(link(anna, ""), 422, "invalid")
        first = link(anna, "  Anna   Khan ").json()["link"]
        assert first["name"] == "Anna Khan" and re.fullmatch(r"[\w-]{12}", first["id"]) and link(anna, "Anna").json()["link"] == {"id": first["id"], "name": "Anna"}
        page = client.get(f"/v1/public/{first['id']}", headers=guest).json()
        assert page == {"name": "Anna", "person": 4, "visits": {"deosai": None, "passu": "2025-05"}, "claims": []}
        assert link(ben, "Ben").json()["link"]["id"] != first["id"]  # Works for someone who never chose a traveler.
        for wrong in ("x" * 12, "short", "user:anna-of-hunza"):
            assert client.get(f"/v1/public/{wrong}", headers=guest).status_code in (404, 422)
        assert client.delete("/v1/passport/link", headers=anna).json()["link"] is None
        error(client.get(f"/v1/public/{first['id']}", headers=guest), 404, "not_found")
        again = link(anna, "Anna").json()["link"]["id"]
        assert again != first["id"]
        change(ben, add={f"place-{i}": None for i in range(300)})
        assert len(change(ben, add={f"more-{i}": None for i in range(300)}).json()["visits"]) == 400  # Nobody fills the disk.
        with psycopg.connect(url) as db:
            db.execute("INSERT INTO passport_counts VALUES (now()::date, 'started', 2), (now()::date - 1, 'started', 1), (now()::date, 'shared-me', 4)")
        page = client.get("/v1/numbers", headers=ben).json()["passport"]
        assert page == {"people": 2, "places": 402, "wishing": 0, "links": 2, "crews": 0, "seats": 0, "pages": 0, "photos": 0, "megabytes": 0, "events": {"started": 3, "shared-me": 4}}
        assert client.delete("/v1/me", headers=anna).status_code == 204
        error(client.get(f"/v1/public/{again}", headers=guest), 404, "not_found")
        assert client.get("/v1/passport", headers=anna).json() == empty and len(client.get("/v1/passport", headers=ben).json()["visits"]) == 400


def crews(url):
    """Six windows, one truck: whoever has the address sees it, only accounts sit in it, and nobody is named by their account."""
    with service(url) as (client, _):
        people = [who(f"crew-{n}") for n in "abcdefgh"]
        anna, ben, *rest = people
        stranger, photo = who(str(uuid4()), "guest"), b64encode(b"RIFF\x10\x00\x00\x00WEBPVP8 " + b"x" * 300).decode()
        new = {"name": " Bas 5  Minute Aur ", "place": "hunza-valley", "when": "2026-06", "called": "Anna", "person": 2}
        sit = lambda who_, crew_id, **body: client.post(f"/v1/crews/{crew_id}/seat", headers=who_, json={"called": "Friend", "person": 3, **body})
        see = lambda person, crew_id: client.get(f"/v1/crews/{crew_id}", headers=person)
        error(client.post("/v1/crews", headers=stranger, json=new), 403, "forbidden")
        made = client.post("/v1/crews", headers=anna, json=new).json()
        truck = made["id"]
        assert made == {"id": truck, "name": "Bas 5 Minute Aur", "place": "hunza-valley", "when": "2026-06", "night": True, "owner": True, "mine": 1, "painted": 0, "seats": [{"seat": 1, "name": "Anna", "person": 2, "face": None}]}
        error(sit(stranger, truck), 403, "forbidden")
        error(sit(ben, "x" * 12), 404, "not_found")
        error(sit(ben, truck, seat=1), 409, "taken")
        for bad in ({"seat": 7}, {"person": 0}, {"called": ""}, {"face": "not base64!"}, {"face": b64encode(b"<svg onload=alert(1)>").decode()}, {"face": "A" * 90_000}):
            error(sit(ben, truck, **bad), 422, "invalid")
        seated = sit(ben, truck, seat=4, called="Ben", face=photo).json()
        assert seated["mine"] == 4 and not seated["owner"] and len(seated["seats"][1]["face"]) == 8
        picture = client.get(f"/v1/crews/{truck}/faces/4", headers=stranger)
        assert picture.headers["content-type"] == "image/webp" and picture.content == b64decode(photo)
        error(client.get(f"/v1/crews/{truck}/faces/1", headers=stranger), 404, "not_found")
        # Places the crew knows, counted once each, and only once there is a crew.
        for person, places in ((anna, ["passu", "deosai"]), (ben, ["passu", "gilgit"])):
            client.post("/v1/passport", headers=person, json={"add": dict.fromkeys(places)})
        page = see(stranger, truck).json()
        assert page["painted"] == 3 and page["mine"] is None and page["owner"] is False and "crew-" not in json.dumps(page)
        assert sit(ben, truck, seat=2, called="Ben", keep_face=True).json()["seats"][1] == seated["seats"][1] | {"seat": 2, "person": 3}  # Moves, and keeps the photo.
        assert sit(ben, truck, called="Ben").json()["seats"][1]["face"] is None  # Back to a painted traveler: the photo is gone.
        # Six at most, also when everyone taps at once.
        with ThreadPoolExecutor(6) as pool:
            codes = sorted(r.status_code for r in pool.map(lambda p: sit(p, truck), rest))
        assert codes == [200] * 4 + [409] * 2 and len(see(anna, truck).json()["seats"]) == 6
        # Only its owner changes it or empties someone else's seat; anyone may get off.
        change = {"name": "Chalo", "place": "skardu", "when": None, "night": False}
        error(client.post(f"/v1/crews/{truck}", headers=ben, json=change), 404, "not_found")
        assert client.post(f"/v1/crews/{truck}", headers=anna, json=change).json() | {"seats": []} == page | change | {"owner": True, "mine": 1, "seats": []}
        error(client.delete(f"/v1/crews/{truck}/seats/1", headers=ben), 404, "not_found")
        error(client.delete(f"/v1/crews/{truck}", headers=ben), 404, "not_found")
        assert client.delete(f"/v1/crews/{truck}/seats/6", headers=anna).status_code == client.delete(f"/v1/crews/{truck}/seats/2", headers=ben).status_code == 204
        assert [s["seat"] for s in see(anna, truck).json()["seats"]] == [1, 3, 4, 5]
        assert [c["id"] for c in client.get("/v1/crews", headers=anna).json()["crews"]] == [truck] and client.get("/v1/crews", headers=ben).json()["crews"] == []
        # Whoever made it deletes their account: the truck goes on with the friend who sat down first.
        assert client.delete("/v1/me", headers=anna).status_code == 204
        after = see(stranger, truck).json()
        assert [s["seat"] for s in after["seats"]] == [3, 4, 5]
        heirs = [p for p in rest if see(p, truck).json()["owner"]]
        assert len(heirs) == 1
        for p in [p for p in rest if see(p, truck).json()["mine"]]:
            client.delete(f"/v1/crews/{truck}/seats/{see(p, truck).json()['mine']}", headers=p)
        error(see(stranger, truck), 404, "not_found")  # The last one off takes it away.
        for _ in range(20):
            last = client.post("/v1/crews", headers=ben, json=new)
        error(client.post("/v1/crews", headers=ben, json=new), 409, "full")
        assert client.delete(f"/v1/crews/{last.json()['id']}", headers=ben).status_code == 204
        counts = client.get("/v1/numbers", headers=ben).json()["passport"]
        assert counts["crews"] == counts["seats"] == 19
        client.delete("/v1/me", headers=ben)


def pages(url):
    """A trip on one page: only its owner sees it until they make a link, and a photo goes when it is replaced, taken off or deleted."""
    with service(url) as (client, _):
        anna, ben, guest = who("pages-anna"), who("pages-ben"), who(str(uuid4()), "guest")
        picture = lambda fill: b64encode(b"RIFF\x10\x00\x00\x00WEBPVP8 " + fill * 300).decode()
        new = {"title": " Hunza  in six days ", "called": "Anna", "when": "2026-06", "km": 620, "items": [{"place": "attabad-lake", "caption": " Day  3 ", "photo": picture(b"a")}, {"place": "passu"}, {"place": "khunjerab-pass", "caption": "Cold!", "photo": picture(b"c")}]}
        make = lambda person, **more: client.post("/v1/pages", headers=person, json=new | more)
        save = lambda person, page, **more: client.post(f"/v1/pages/{page['id']}", headers=person, json={k: page[k] for k in ("title", "called", "when", "km")} | {"items": [{"id": i["id"], "place": i["place"], "caption": i["caption"], "keep": i["photo"]} for i in page["items"]]} | more)
        see = lambda person, address, rest="": client.get(f"/v1/pages/{address}{rest}", headers=person)
        error(make(guest), 403, "forbidden")
        for bad in ({"title": ""}, {"items": []}, {"items": new["items"] * 2}, {"km": 0}, {"when": "June"}, {"items": [{"place": "passu", "photo": b64encode(b"<svg onload=alert(1)>").decode()}]}, {"items": [{"place": "passu", "photo": "A" * 250_000}]}, {"items": [{"place": "passu", "caption": "x" * 29}]}):
            error(make(anna, **bad), 422, "invalid")
        page = make(anna).json()
        assert (page["title"], page["link"], page["owner"]) == ("Hunza in six days", None, True) and [(i["place"], i["caption"], i["photo"]) for i in page["items"]] == [("attabad-lake", "Day 3", True), ("passu", "", False), ("khunjerab-pass", "Cold!", True)]
        first, painted, last = page["items"]
        assert see(anna, page["id"], f"/photos/{first['id']}").content == b64decode(picture(b"a")) and see(anna, page["id"], f"/photos/{painted['id']}").status_code == 404
        for person in (ben, guest):  # Knowing the id is not enough.
            error(see(person, page["id"]), 404, "not_found")
            error(see(person, page["id"], f"/photos/{first['id']}"), 404, "not_found")
        error(save(ben, page), 404, "not_found")
        for answer in (client.delete(f"/v1/pages/{page['id']}", headers=ben), client.post(f"/v1/pages/{page['id']}/link", headers=ben), client.delete(f"/v1/pages/{page['id']}/link", headers=ben)):
            error(answer, 404, "not_found")
        # Turned round, with another caption: both photos stay as they are. Then one is replaced and one taken off.
        turned = save(anna, page | {"items": [last | {"caption": "So cold"}, painted, first]}, when=None, km=None).json()
        assert turned == page | {"when": None, "km": None, "items": [last | {"caption": "So cold"}, painted, first]}
        changed = save(anna, page, items=[{"id": first["id"], "place": "attabad-lake", "photo": picture(b"b")}, {"id": last["id"], "place": "khunjerab-pass", "keep": False}]).json()
        assert [i["photo"] for i in changed["items"]] == [True, False] and not {i["id"] for i in changed["items"]} & {first["id"], painted["id"], last["id"]}
        for old in (first, last):
            error(see(anna, page["id"], f"/photos/{old['id']}"), 404, "not_found")
        # A photo of someone else's page cannot be taken over by naming it.
        other = make(ben).json()
        taken = save(ben, other, items=[{"id": changed["items"][0]["id"], "place": "passu", "keep": True}]).json()
        assert not taken["items"][0]["photo"] and see(anna, page["id"]).json() == changed
        # The link: the page and its photos for anyone, nothing that leads to its owner, and gone when taken back.
        link = client.post(f"/v1/pages/{page['id']}/link", headers=anna).json()["link"]
        assert link != page["id"] and client.post(f"/v1/pages/{page['id']}/link", headers=anna).json()["link"] == link
        shown = see(guest, link).json()
        assert shown == {k: v for k, v in changed.items() if k not in ("id", "link")} | {"owner": False} and page["id"] not in json.dumps(shown)
        assert see(guest, link, f"/photos/{changed['items'][0]['id']}").headers["content-type"] == "image/webp"
        error(client.post(f"/v1/pages/{link}", headers=anna, json=new), 404, "not_found")  # Changed by its id only.
        assert client.delete(f"/v1/pages/{page['id']}/link", headers=anna).json()["link"] is None
        error(see(guest, link), 404, "not_found")
        error(see(guest, link, f"/photos/{changed['items'][0]['id']}"), 404, "not_found")
        assert client.post(f"/v1/pages/{page['id']}/link", headers=anna).json()["link"] != link
        assert client.get("/v1/pages", headers=anna).json()["pages"] == [{"id": page["id"], "title": "Hunza in six days", "when": "2026-06", "linked": True, "places": ["attabad-lake", "khunjerab-pass"]}]
        # Nobody fills the disk, also not with many at once.
        with ThreadPoolExecutor(6) as pool:
            codes = sorted(r.status_code for r in pool.map(lambda _: make(ben, items=[{"place": "passu"}]), range(14)))
        assert codes == [200] * 11 + [409] * 3
        assert app.state.store.save_page("user:pages-cy", None, title="t", called="c", when=None, km=None, items=[{"id": None, "place": "passu", "caption": "", "photo": b"x", "keep": False}], space=0) == "space"
        counts = client.get("/v1/numbers", headers=ben).json()["passport"]
        assert (counts["pages"], counts["photos"]) == (13, 1)
        assert client.delete(f"/v1/pages/{other['id']}", headers=ben).status_code == 204
        for person in (anna, ben):
            assert client.delete("/v1/me", headers=person).status_code == 204
        with psycopg.connect(url) as db:
            assert db.execute("SELECT (SELECT count(*) FROM trip_pages), (SELECT count(*) FROM trip_photos)").fetchone() == (0, 0)


def numbers(url):
    """Only usable results are counted; the totals carry on from the old app and survive deletion."""
    with service(url) as (client, control):
        ann, ben = who("ann-of-numbers"), who("ben-of-numbers")
        start, day = client.get("/v1/stats", headers=ann).json(), client.get("/v1/numbers", headers=ben).json()["days"][-1]
        assert start["since"] == "2026-10-18" and start["questions"] >= 120 and start["trips"] >= 28
        events(ask(client, ann)); events(client.post("/v1/trips", headers=ben, json=TRIP))
        control["fail"] = RuntimeError("provider detail")
        events(ask(client, ann))
        control["fail"] = None
        with psycopg.connect(url) as db:  # The website writes these when an address is confirmed.
            db.execute("INSERT INTO signups VALUES (now()::date - 1, 'google', 3), (now()::date - 1, 'email', 1)")
        now = {**start, "questions": start["questions"] + 1, "trips": start["trips"] + 1, "signups": start["signups"] + 4}
        assert client.get("/v1/stats", headers=ann).json() == now
        assert client.get("/v1/numbers", headers=ben).json()["days"][-1]["people"] == day["people"] + 2
        assert client.delete("/v1/me", headers=ann).status_code == 204
        page = client.get("/v1/numbers", headers=ben).json()
        assert page["totals"] == now and len(page["days"]) == 30 and page["ai_calls_today"]["limit"] == 1000
        assert page["days"][-1]["questions"] == day["questions"] + 1 and page["days"][-1]["people"] == day["people"] + 1
        assert "-of-numbers" not in json.dumps(page)
        with psycopg.connect(url) as db:  # The website writes these; the last 30 days are added up.
            db.execute("INSERT INTO invites VALUES (now()::date - 2, 'trip', 'shown', 4), (now()::date - 3, 'trip', 'shown', 1), (now()::date - 2, 'trip', 'joined', 2), (now()::date - 40, 'trip', 'shown', 9)")
        assert client.get("/v1/numbers", headers=ben).json()["invites"] == {"trip": {"shown": 5, "joined": 2}}


def concurrency(url):
    with service(url, concurrent_workflows=1) as (client, control), ThreadPoolExecutor(8) as pool:
        control["hold"] = Event()
        running = pool.submit(ask, client, who("slow"))
        assert control["started"].wait(20)
        error(ask(client, who("waiting")), 503, "busy")  # At once, not queued, and the allowance is returned.
        assert client.get("/v1/usage", headers=who("waiting")).json()["chat"]["remaining"] == 10
        control["hold"].set()
        assert events(running.result())[-1][0] == "answer"
    with service(url) as (client, _):
        # Claims by one person wait for each other, so parallel requests can never pass the limit.
        with psycopg.connect(url) as held, ThreadPoolExecutor(1) as pool:
            held.execute("SELECT pg_advisory_xact_lock(hashtextextended('guest:locked', 0))")
            waiting = pool.submit(app.state.store.claim, uuid4(), "guest:locked", "chat", limit=1, window_seconds=60, cooldown_seconds=0)
            try:
                waiting.result(timeout=0.5)
            except TimeoutError:
                held.rollback()
            else:
                raise AssertionError("a claim did not wait for the same person's other claim")
            waiting.result(timeout=10)
        def claim(_):
            try:
                app.state.store.claim(uuid4(), "guest:racer", "chat", limit=3, window_seconds=3600, cooldown_seconds=0)
                return 1
            except UsageLimitError:
                return 0
        with ThreadPoolExecutor(8) as pool:
            assert sum(pool.map(claim, range(24))) == 3
        # Two answers finishing at once in one conversation are both kept, in order.
        thread = events(ask(client, who("twin")))[-1][1]["conversation_id"]
        turn = app.state.store.turns("user:twin", thread)[0]["turn"]
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(lambda _: app.state.store.save_turn("user:twin", thread, uuid4(), turn), range(8)))
        assert [r["position"] for r in app.state.store._all("SELECT position FROM turns WHERE conversation_id = %s ORDER BY position", (thread,))] == list(range(1, 10))
        try:
            app.state.store.save_turn("user:stranger", thread, uuid4(), turn)
        except PermissionError:
            pass
        else:
            raise AssertionError("a stranger wrote into a conversation")


def daily_allowance(url):
    """The paid-call total survives restarts, which the in-memory limiter alone did not."""
    today = datetime.now(ZoneInfo("America/Los_Angeles")).date()
    with service(url) as (client, _):
        before = app.state.store.provider_calls(today).get("generation", 0)
        events(ask(client, who("daily")))
        assert app.state.store.provider_calls(today)["generation"] == before + 1
    with service(url, generation_calls_per_day=before + 1) as (client, _):
        error(ask(client, who("daily2")), 503, "daily_limit")


def trips(url):
    with service(url) as (client, control):
        me, start = who("planner"), (datetime.now(ZoneInfo("Asia/Karachi")).date() + timedelta(days=3)).isoformat()
        for change in ({"days": 0}, {"transport": "Rocket"}, {"interests": []}, {"departure": " "}, {"start_date": "2020-01-01"}):
            error(client.post("/v1/trips", headers=me, json={**TRIP, **change}), 422, "invalid")
        assert client.get("/v1/usage", headers=me).json()["trip_plan"]["remaining"] == 3
        got = events(client.post("/v1/trips", headers=me, json={**TRIP, "start_date": start}))
        name, trip = got[-1]
        assert name == "trip" and trip["status"] == "complete" and trip["start_date"] == start, trip["limitations"]
        assert trip["preferences"]["month"] == datetime.fromisoformat(start).strftime("%B")
        assert [d["place"] for d in trip["days"]] == ["Karimabad", "Gilgit"] and trip["days"][0]["kind"] == "Travel day"
        assert trip["profile"]["stops"] == [{"label": "Start", "place": "Gilgit", "metres": 1470}, {"label": "Day 1", "place": "Karimabad", "metres": 2400},
                                            {"label": "Day 2", "place": "Gilgit", "metres": 1470}], trip["profile"]
        assert trip["overview"] == "Go north. [^1]" and trip["days"][0]["text"] == "Take the road. [^1] [^2]"
        assert trip["checklist"][0].startswith("Carry your CNIC") and trip["exports"] == ["md", "html", "ics"]
        saved = client.get(f"/v1/trips/{trip['id']}", headers=me).json()
        assert {**saved, "created_at": 0} == {**trip, "created_at": 0}
        assert client.get("/v1/trips", headers=me).json()["trips"][0]["preferences"]["destination"] == "Hunza"
        for kind, text in (("md", "# Gilgit → Hunza"), ("html", "<h1>"), ("ics", "BEGIN:VCALENDAR")):
            export = client.get(f"/v1/trips/{trip['id']}/export/{kind}", headers=me)
            assert export.status_code == 200 and text in export.text and f'gilgit-hunza-trip.{kind}"' in export.headers["content-disposition"]
        for method, path in (("GET", ""), ("GET", "/export/md"), ("DELETE", "")):
            error(client.request(method, f"/v1/trips/{trip['id']}{path}", headers=who("nosy")), 404, "not_found")
        # Deleting an account's data removes it all.
        events(ask(client, me))
        assert client.delete("/v1/me", headers=me).status_code == 204
        assert client.get("/v1/trips", headers=me).json() == {"trips": []} and client.get("/v1/conversations", headers=me).json() == {"conversations": []}
        assert not app.state.store._all("SELECT 1 FROM requests WHERE subject = 'user:planner'")


def heights(url):
    """The altitude profile shows each day's highest named place and never guesses."""
    import geo
    from presentation import height_profile
    def profile(*titles, live=None):
        days = [{"day": i, "title": t, "text": ""} for i, t in enumerate(titles, 1)]
        return height_profile({"preferences": {"departure": "Islamabad"}, "days": days, "live": live})
    got = profile("Islamabad to Naran", "Lulusar Lake and upper Kaghan", "Naran to Islamabad", live={"route": {"seasonal_passes": ["Babusar Pass"]}})
    assert [(s["place"], s["metres"]) for s in got["stops"]] == [("Islamabad", 580), ("Naran", 2430), ("Lulusar Lake", round(geo.height("Lulusar Lake"), -1)), ("Islamabad", 580)], got
    assert geo.height("Lulusar Lake") > 3300 and got["passes"] == [{"name": "Babusar Pass", "metres": 4170}]
    assert profile("Islamabad to Naran", "A day in Nowhere") is None and profile("Islamabad to Naran") is None
    with patch.dict(geo.TOWN_HEIGHT, {"Naran": 0}):
        assert profile("Islamabad to Naran", "Lulusar Lake and Naran") is None
    assert all(geo.height(name) for name in geo.PLACES), "a place has no height"


def same_as_streamlit(url):
    """The same questions give the same stored turns as Streamlit's in-memory conversation."""
    questions = ["Best season for Skardu?", "How long does the trek take?", "What about hotels there?"]
    retriever, chat, _ = fakes()
    graph, thread = build_workflow(retriever, chat, chat, checkpointer=InMemorySaver()), str(uuid4())
    expected = [run_question(graph, q, thread_id=thread) for q in questions][-1]["turns"]
    with service(url) as (client, _):
        conversation_id = None
        for question in questions:
            body = {"conversation_id": conversation_id} if conversation_id else {}
            conversation_id = events(ask(client, who("parity"), question, **body))[-1][1]["conversation_id"]
        stored = [row["turn"] for row in app.state.store.turns("user:parity", conversation_id)]
    assert stored == json.loads(json.dumps(expected)) and len(stored) == 3


def packaging(url):
    """The server's packages match Streamlit's versions, and the API never loads Streamlit."""
    shared = {line for line in Path("requirements.txt").read_text().split() if not line.startswith(("streamlit", "PyMuPDF"))}
    assert shared <= set(Path("requirements-api.txt").read_text().split())
    assert "streamlit" not in sys.modules, "the API imported Streamlit"
    with patch.dict(os.environ, {}):
        store = Store(url)
        store.open(); store.migrate(); store.close()  # Migrations run once.


def main():
    schema = f"verify_{uuid4().hex[:12]}"
    url = f"{BASE}?options=-csearch_path%3D{schema}"
    with psycopg.connect(BASE, autocommit=True) as db:
        db.execute(f"CREATE SCHEMA {schema}")
        try:
            for check in (access, conversation, limits, accounts, passport, crews, pages, numbers, concurrency, daily_allowance, trips, heights, same_as_streamlit, packaging):
                check(url)
                print(f"ok  {check.__name__}", flush=True)
        finally:
            db.execute(f"DROP SCHEMA {schema} CASCADE")
    print("API checks passed. Paid calls: 0.")


if __name__ == "__main__":
    main()
