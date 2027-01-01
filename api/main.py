"""Private HTTP API for the website: uvicorn api.main:app --host 127.0.0.1 --port 8100 --workers 1

Only the website's server calls it. Every /v1 request carries X-Internal-Key (the shared secret) and X-Subject
("user:<id>" or "guest:<id>"), which the website sets after checking the session, and for guests X-Client-Ip. Never
forward any of them from a browser.
"""

import asyncio
from base64 import b64decode
import binascii
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from datetime import date
from hashlib import sha256
from hmac import compare_digest, new as hmac
from ipaddress import ip_address, ip_network
import json
import logging
import os
import re
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, Header, HTTPException, Path as PathParam, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

import feedback
import presentation as show
import rag  # Loads .env.
from workflow import OMITTED_NOTE

from . import views
from .engine import FAILED, ApiError, Engine
from .store import Store

log = logging.getLogger("north.api")
SUBJECT = re.compile(r"(?:user|guest):[A-Za-z0-9_-]{1,64}")
HEARTBEAT_SECONDS = 15  # Keeps proxies from closing a stream while the model is writing.


def _settings():
    url, key = os.getenv("DATABASE_URL", "").strip(), os.getenv("INTERNAL_API_KEY", "").strip()
    if not url:
        raise RuntimeError("Set DATABASE_URL to the app's Postgres database.")
    if len(key) < 32:
        raise RuntimeError("Set INTERNAL_API_KEY to a random secret of at least 32 characters.")
    return url, key


@asynccontextmanager
async def lifespan(app):
    url, app.state.key = _settings()
    store = Store(url)
    await asyncio.to_thread(store.open)
    app.state.store = store
    app.state.engine = await asyncio.to_thread(app.state.make_engine, store)
    # More threads than allowed runs, so a busy service answers "busy" at once instead of queueing.
    app.state.runs = ThreadPoolExecutor(app.state.engine.policy.concurrent_workflows + 8, thread_name_prefix="run")
    try:
        yield
    finally:
        await asyncio.to_thread(app.state.runs.shutdown)  # Let paid answers finish and save.
        store.close()


docs = {} if os.getenv("API_DOCS") == "1" else {"docs_url": None, "redoc_url": None, "openapi_url": None}
app = FastAPI(title="North Tours API", lifespan=lifespan, **docs)
app.state.make_engine = Engine


def identity(request: Request, x_internal_key: Annotated[str, Header()] = "", x_subject: Annotated[str, Header()] = ""):
    if not compare_digest(x_internal_key.encode(), request.app.state.key.encode()):
        raise HTTPException(401, {"code": "unauthorized", "message": "Not authorized."})
    if not SUBJECT.fullmatch(x_subject):
        raise HTTPException(400, {"code": "invalid", "message": "Missing or invalid subject."})
    return x_subject


def client_address(request: Request, x_client_ip: Annotated[str, Header(max_length=64)] = ""):
    """A keyed hash, so stored addresses cannot be read back; an IPv6 home or phone counts as its whole /64."""
    try:
        ip = ip_address(x_client_ip)
    except ValueError:
        return None
    network = ip_network((ip, 64), strict=False) if ip.version == 6 else ip
    return hmac(request.app.state.key.encode(), str(network).encode(), sha256).hexdigest()


Subject = Annotated[str, Depends(identity)]
Address = Annotated[str | None, Depends(client_address)]


@app.exception_handler(HTTPException)
async def http_error(request, error):
    detail = error.detail if isinstance(error.detail, dict) else {"code": "error", "message": str(error.detail)}
    return JSONResponse({"error": detail}, error.status_code)


@app.exception_handler(ApiError)
async def api_error(request, error):
    return JSONResponse({"error": {"code": error.code, "message": error.message}}, error.status)


@app.exception_handler(RequestValidationError)
async def validation_error(request, error):
    first = error.errors()[0]
    field = ".".join(str(part) for part in first["loc"][1:])
    return JSONResponse({"error": {"code": "invalid", "message": f"{field}: {first['msg']}" if field else first["msg"]}}, 422)


def found(value, what):
    if not value:
        raise ApiError(404, "not_found", f"This {what} was not found.")
    return value


# ---------- streaming ----------
def _event(name, data):
    return f"event: {name}\ndata: {json.dumps(jsonable_encoder(data), ensure_ascii=False)}\n\n"


async def stream(request, run):
    """Server-sent events from a worker thread. Refusals before any work are plain HTTP errors.

    The run continues if the reader leaves, so an answer that was already paid for is still saved.
    """
    loop, queue = asyncio.get_running_loop(), asyncio.Queue()

    def emit(name, data):
        loop.call_soon_threadsafe(queue.put_nowait, (name, data))

    def work():
        try:
            run(emit)
        except ApiError as error:
            emit("error", error)
        except Exception:
            log.exception("Unexpected error in a run")
            emit("error", ApiError(500, "failed", FAILED))
        finally:
            emit(None, None)
    request.app.state.runs.submit(work)
    first = await queue.get()
    if first[0] == "error":
        raise first[1]

    async def events():
        name, data = first
        while name is not None:
            yield _event(name, {"code": data.code, "message": data.message} if name == "error" else data)
            while True:
                try:
                    name, data = await asyncio.wait_for(queue.get(), HEARTBEAT_SECONDS)
                    break
                except TimeoutError:
                    yield ": waiting\n\n"
    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


# ---------- requests ----------
class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Ask(Body):
    question: Annotated[str, Field(min_length=1, max_length=4000)]  # The policy sets the real limit and its message.
    conversation_id: UUID | None = None
    request_id: UUID = Field(default_factory=uuid4)


class Trip(Body):
    departure: str
    destination: str
    days: int
    transport: str
    budget: str
    month: str = "Not specified"
    interests: list[str]
    start_date: date | None = None
    request_id: UUID = Field(default_factory=uuid4)


class Rating(Body):
    turn_id: UUID
    rating: Literal["up", "down", ""]  # "" withdraws the rating.
    reason: Literal["", "incorrect", "missing", "irrelevant", "citations", "other"] = ""


Place = Annotated[str, Field(pattern=r"^[a-z0-9-]{2,80}$")]  # The website knows which places there are, and ignores any other.


class Passport(Body):
    add: Annotated[dict[Place, Annotated[str, Field(pattern=r"^(\d{4}(-(0[1-9]|1[0-2]))?)?$")] | None], Field(max_length=300)] = {}
    remove: Annotated[list[Place], Field(max_length=300)] = []
    wishes: Annotated[dict[Annotated[int, Field(ge=2027, le=2100)], Annotated[list[Place], Field(max_length=5)]], Field(max_length=4)] = {}
    person: Annotated[int | None, Field(ge=1, le=99)] = None
    claims: Annotated[dict[Literal["alto"], bool], Field(max_length=5)] = {}


class Link(Body):
    name: Annotated[str, Field(min_length=1, max_length=40)]  # What the public page calls them.


CrewId = Annotated[str, PathParam(pattern=r"^[A-Za-z0-9_-]{12}$")]
Seat = Annotated[int, PathParam(ge=1, le=6)]
Called = Annotated[str, Field(min_length=1, max_length=40)]


class Crew(Body):
    name: Annotated[str, Field(min_length=1, max_length=28)]  # As long as the board on the truck can take.
    place: Place
    when: Annotated[str, Field(pattern=r"^\d{4}(-(0[1-9]|1[0-2]))?$")] | None = None
    night: bool = True


class NewCrew(Crew):
    called: Called
    person: Annotated[int, Field(ge=1, le=99)]


class Sit(Body):
    seat: Annotated[int, Field(ge=1, le=6)] | None = None
    called: Called
    person: Annotated[int, Field(ge=1, le=99)]
    face: Annotated[str, Field(max_length=82_000)] | None = None  # WebP in base64, made small and clean by the website (web/lib/face.ts).
    keep_face: bool = False


PageId = CrewId
RowId = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{12}$")]


class PageItem(Body):
    id: RowId | None = None  # A photo that is already on the page.
    place: Place
    caption: Annotated[str, Field(max_length=28)] = ""  # As long as the white edge under a photo can take.
    photo: Annotated[str, Field(max_length=240_000)] | None = None  # WebP in base64, made clean by the website (web/lib/face.ts).
    keep: bool = False  # Holds on to the photo that `id` has.


class TripPage(Body):
    title: Annotated[str, Field(min_length=1, max_length=34)]
    called: Called
    when: Annotated[str, Field(pattern=r"^\d{4}(-(0[1-9]|1[0-2]))?$")] | None = None
    km: Annotated[int, Field(ge=1, le=9999)] | None = None
    items: Annotated[list[PageItem], Field(min_length=1, max_length=3)]


class Claim(Body):
    guest_id: UUID


# ---------- routes ----------
@app.get("/health")
def health(request: Request):
    try:
        ok = request.app.state.store.ping()
    except Exception:
        ok = False
    return JSONResponse({"status": "ok" if ok else "database unavailable"}, 200 if ok else 503)


@app.get("/v1/config")
def config(request: Request, subject: Subject):
    return views.config_view(request.app.state.engine.policy)


@app.get("/v1/usage")
def usage(request: Request, subject: Subject):
    return request.app.state.engine.usage(subject)


@app.get("/v1/stats")
def stats(request: Request, subject: Subject):
    return request.app.state.store.totals()


@app.get("/v1/numbers")
def numbers(request: Request, subject: Subject):
    """For the site's owner. The website decides who that is, and never passes this path on from a browser."""
    return request.app.state.engine.numbers()


@app.post("/v1/chat")
async def chat(request: Request, subject: Subject, address: Address, body: Ask):
    engine = request.app.state.engine
    return await stream(request, lambda emit: engine.ask(subject, address, body.question, body.request_id, body.conversation_id, emit))


@app.get("/v1/conversations")
def conversations(request: Request, subject: Subject):
    return {"conversations": request.app.state.store.conversations(subject)}


@app.get("/v1/conversations/{conversation_id}")
def conversation(request: Request, subject: Subject, conversation_id: UUID):
    turns = found(request.app.state.store.turns(subject, conversation_id), "conversation")
    return {"id": conversation_id, "turns": [views.turn_view(row) for row in turns]}


@app.delete("/v1/conversations/{conversation_id}", status_code=204)
def delete_conversation(request: Request, subject: Subject, conversation_id: UUID):
    found(request.app.state.store.delete_conversation(subject, conversation_id), "conversation")


@app.post("/v1/feedback", status_code=204)
def rate(request: Request, subject: Subject, body: Rating):
    row = found(request.app.state.store.turn(subject, body.turn_id), "answer")
    flags = feedback.answer_flags(row["turn"], not_found_text=rag.NOT_FOUND, omitted_note=OMITTED_NOTE)
    request.app.state.store.rate(body.turn_id, body.rating, body.reason if body.rating == "down" else "", flags)


@app.post("/v1/trips")
async def plan_trip(request: Request, subject: Subject, address: Address, body: Trip):
    engine, preferences = request.app.state.engine, body.model_dump(exclude={"start_date", "request_id"})
    return await stream(request, lambda emit: engine.plan(subject, address, preferences, body.start_date, body.request_id, emit))


@app.get("/v1/trips")
def trips(request: Request, subject: Subject):
    return {"trips": request.app.state.store.trips(subject)}


@app.get("/v1/trips/{trip_id}")
def trip(request: Request, subject: Subject, trip_id: UUID):
    return views.trip_view(found(request.app.state.store.trip(subject, trip_id), "trip"))


@app.get("/v1/trips/{trip_id}/export/{kind}")
def export(request: Request, subject: Subject, trip_id: UUID, kind: Literal["md", "html", "ics"]):
    plan = found(request.app.state.store.trip(subject, trip_id), "trip")["plan"]
    if kind == "ics" and not (plan.get("start_date") and plan.get("days")):
        raise ApiError(422, "invalid", "A calendar needs a start date and a day-by-day schedule.")
    build, media = {"md": (show.markdown_export, "text/markdown"), "html": (show.html_export, "text/html"),
                    "ics": (show.ics_export, "text/calendar")}[kind]
    return Response(build(plan), media_type=media,
                    headers={"Content-Disposition": f'attachment; filename="{show.export_name(plan)}.{kind}"'})


@app.delete("/v1/trips/{trip_id}", status_code=204)
def delete_trip(request: Request, subject: Subject, trip_id: UUID):
    found(request.app.state.store.delete_trip(subject, trip_id), "trip")


def member(subject):
    if not subject.startswith("user:"):
        raise ApiError(403, "forbidden", "Sign in first.")
    return subject


@app.get("/v1/passport")
def passport(request: Request, subject: Subject):
    return request.app.state.store.passport(member(subject))


@app.post("/v1/passport")
def change_passport(request: Request, subject: Subject, body: Passport):
    return request.app.state.store.change_passport(member(subject), **body.model_dump())


@app.post("/v1/passport/link")
def link_passport(request: Request, subject: Subject, body: Link):
    return request.app.state.store.link_passport(member(subject), " ".join(body.name.split()) or "A traveler")


@app.delete("/v1/passport/link")
def unlink_passport(request: Request, subject: Subject):
    return request.app.state.store.link_passport(member(subject), None)


@app.get("/v1/public/{link}")
def public_passport(request: Request, subject: Subject, link: Annotated[str, PathParam(pattern=r"^[A-Za-z0-9_-]{12}$")]):
    """For the website's own page of a shared passport. It never passes this path on from a browser."""
    return found(request.app.state.store.public_passport(link), "passport")


def read_webp(text, most):
    """A picture as the website sends it, or None for none."""
    try:
        picture = b64decode(text, validate=True) if text else None
    except binascii.Error:
        raise ApiError(422, "invalid", "That picture could not be read.") from None
    if picture and not (picture[:4] == b"RIFF" and picture[8:12] == b"WEBP" and len(picture) <= most):
        raise ApiError(422, "invalid", "That picture could not be read.")
    return picture


def tidy_name(text, otherwise):
    return " ".join(text.split()) or otherwise


@app.get("/v1/crews")
def crews(request: Request, subject: Subject):
    return {"crews": request.app.state.store.crews(member(subject))}


@app.post("/v1/crews")
def make_crew(request: Request, subject: Subject, body: NewCrew):
    made = request.app.state.store.make_crew(member(subject), name=tidy_name(body.name, "Our trip"), place=body.place, when=body.when, night=body.night, called=tidy_name(body.called, "A traveler"), person=body.person)
    if not made:
        raise ApiError(409, "full", "You have 20 trucks already. Delete one you no longer need.")
    return made


@app.get("/v1/crews/{crew_id}")
def crew(request: Request, subject: Subject, crew_id: CrewId):
    return found(request.app.state.store.crew(subject, crew_id), "truck")


@app.post("/v1/crews/{crew_id}")
def change_crew(request: Request, subject: Subject, crew_id: CrewId, body: Crew):
    store = request.app.state.store
    found(store.change_crew(member(subject), crew_id, name=tidy_name(body.name, "Our trip"), place=body.place, when=body.when, night=body.night), "truck")
    return store.crew(subject, crew_id)


@app.delete("/v1/crews/{crew_id}", status_code=204)
def delete_crew(request: Request, subject: Subject, crew_id: CrewId):
    found(request.app.state.store.delete_crew(member(subject), crew_id), "truck")


@app.post("/v1/crews/{crew_id}/seat")
def sit(request: Request, subject: Subject, crew_id: CrewId, body: Sit):
    """Only the website's own route calls this, after it has made the photo small and taken everything but the picture out of it."""
    face, store = read_webp(body.face, 60_000), request.app.state.store
    problem = store.sit(member(subject), crew_id, seat=body.seat, called=tidy_name(body.called, "A traveler"), person=body.person, face=face, keep_face=body.keep_face)
    if problem:
        raise {"gone": ApiError(404, "not_found", "This truck was not found."), "full": ApiError(409, "full", "All six seats are taken."),
               "taken": ApiError(409, "taken", "Someone has just taken that seat. Pick another one.")}[problem]
    return store.crew(subject, crew_id)


@app.delete("/v1/crews/{crew_id}/seats/{seat}", status_code=204)
def leave(request: Request, subject: Subject, crew_id: CrewId, seat: Seat):
    found(request.app.state.store.leave(member(subject), crew_id, seat), "seat")


@app.get("/v1/crews/{crew_id}/faces/{seat}")
def face(request: Request, subject: Subject, crew_id: CrewId, seat: Seat):
    return Response(found(request.app.state.store.face(crew_id, seat), "photo"), media_type="image/webp")


@app.get("/v1/pages")
def pages(request: Request, subject: Subject):
    return {"pages": request.app.state.store.pages(member(subject))}


def save_page(request, subject, page_id, body):
    """Only the website's own route calls this, after it has redrawn each photo so that nothing but the picture is left in it."""
    items, store = [{"id": i.id, "place": i.place, "caption": " ".join(i.caption.split()), "photo": read_webp(i.photo, 180_000), "keep": i.keep} for i in body.items], request.app.state.store
    saved = store.save_page(member(subject), page_id, title=tidy_name(body.title, "My trip"), called=tidy_name(body.called, "A traveler"), when=body.when, km=body.km, items=items)
    if saved in ("gone", "full", "space"):
        raise {"gone": ApiError(404, "not_found", "This page was not found."), "full": ApiError(409, "full", "You have 12 trip pages already. Delete one you no longer need."),
               "space": ApiError(409, "space", "We have no room for more photos right now. Save the picture to your phone instead.")}[saved]
    return store.page(subject, saved)


@app.post("/v1/pages")
def make_page(request: Request, subject: Subject, body: TripPage):
    return save_page(request, subject, None, body)


@app.get("/v1/pages/{page_id}")
def page(request: Request, subject: Subject, page_id: PageId):
    return found(request.app.state.store.page(subject, page_id), "page")


@app.post("/v1/pages/{page_id}")
def change_page(request: Request, subject: Subject, page_id: PageId, body: TripPage):
    return save_page(request, subject, page_id, body)


@app.delete("/v1/pages/{page_id}", status_code=204)
def delete_page(request: Request, subject: Subject, page_id: PageId):
    found(request.app.state.store.delete_page(member(subject), page_id), "page")


@app.post("/v1/pages/{page_id}/link")
def link_page(request: Request, subject: Subject, page_id: PageId):
    found(request.app.state.store.link_page(member(subject), page_id, True), "page")
    return request.app.state.store.page(subject, page_id)


@app.delete("/v1/pages/{page_id}/link")
def unlink_page(request: Request, subject: Subject, page_id: PageId):
    found(request.app.state.store.link_page(member(subject), page_id, False), "page")
    return request.app.state.store.page(subject, page_id)


@app.get("/v1/pages/{page_id}/photos/{photo_id}")
def page_photo(request: Request, subject: Subject, page_id: PageId, photo_id: PageId):
    return Response(found(request.app.state.store.page_photo(subject, page_id, photo_id), "photo"), media_type="image/webp")


@app.post("/v1/claim")
def claim(request: Request, subject: Subject, body: Claim):
    return request.app.state.store.adopt(f"guest:{body.guest_id}", member(subject))


@app.delete("/v1/me", status_code=204)
def delete_me(request: Request, subject: Subject):
    request.app.state.store.delete_subject(subject)
