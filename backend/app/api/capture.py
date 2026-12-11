"""Lead capture endpoints.

/api/public/* : unauthenticated customer-facing endpoints (rate limited, size limited).
               They return only a reference — never processing results or other leads.
/api/capture/*: staff endpoints (auth) for simulated channels, imports and demo data.
"""
import json
import logging
import queue
import threading
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal, get_db
from app.models import User
from app.security.deps import get_current_user
from app.security.rate_limit import client_key, limiter
from app.services import chat, files, intake, worker
from app.services.app_config import get_config

public = APIRouter(prefix="/api/public", tags=["public capture"])
staff = APIRouter(prefix="/api/capture", tags=["capture (staff)"])
log = logging.getLogger("lead_engine.chat")


def dispatch(lead_id: int, user_id: int | None = None) -> None:
    if get_settings().enable_worker:
        worker.enqueue(lead_id, user_id)


def _limit(request: Request, scope: str) -> None:
    limiter.check(client_key(request, scope), get_settings().capture_rate_limit_per_minute)


class ContactForm(BaseModel):
    customer_name: str | None = Field(None, max_length=120)
    email: str | None = Field(None, max_length=254)
    phone: str | None = Field(None, max_length=40)
    address: str | None = Field(None, max_length=200)
    city: str | None = Field(None, max_length=80)
    state: str | None = Field(None, max_length=40)
    zip_code: str | None = Field(None, max_length=10)
    requested_service: str | None = Field(None, max_length=120)
    message: str = Field(min_length=1, max_length=5000)
    website: str | None = Field(None, description="Honeypot — must stay empty")

    @field_validator("email")
    @classmethod
    def _email(cls, v: str | None) -> str | None:
        if v and ("@" not in v or " " in v.strip()):
            raise ValueError("Invalid email address")
        return v.strip().lower() if v else v

    @field_validator("zip_code")
    @classmethod
    def _zip(cls, v: str | None) -> str | None:
        if v and not v.strip()[:5].isdigit():
            raise ValueError("ZIP code must be 5 digits")
        return v.strip()[:5] if v else v


class MessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=5000)


@public.post("/contact", status_code=202)
def submit_contact_form(body: ContactForm, request: Request, db: Session = Depends(get_db)) -> dict:
    _limit(request, "capture")
    if body.website:  # bot filled the hidden field
        raise HTTPException(status_code=400, detail="Submission rejected")
    form = body.model_dump(exclude={"message", "website"})
    try:
        lead = intake.create_inbound(db, source="web_form", message=body.message, form=form)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from None
    db.commit()
    dispatch(lead.id)
    return {"received": True, "reference": f"LB-{lead.id:05d}", "lead_id": lead.id}


@public.post("/message", status_code=202)
def submit_message(body: MessageIn, request: Request, db: Session = Depends(get_db)) -> dict:
    _limit(request, "capture")
    try:
        lead = intake.create_inbound(db, source="message", message=body.message)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from None
    db.commit()
    dispatch(lead.id)
    return {"received": True, "reference": f"LB-{lead.id:05d}", "lead_id": lead.id}


# --------------------------------------------------------------- chatbot
# The assistant answers on its own and leads are created/updated automatically (services/chat.py).
# The session id (32 random URL-safe chars) is the only key to a transcript; responses never include
# captured fields, scores, classifications or other customers' data.
class ChatMessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


def _conv_or_404(db: Session, session_id: str):
    conv = chat.get(db, session_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


class MyChats(BaseModel):
    session_ids: list[str] = Field(max_length=50)


@public.post("/appointments")
def my_appointments(body: MyChats, request: Request, db: Session = Depends(get_db)) -> dict:
    """Upcoming visits for this browser's own chats. POST so session ids stay out of URLs and logs."""
    limiter.check(client_key(request, "my_appointments"), 60)
    return {"items": chat.upcoming_appointments(db, body.session_ids)}


@public.get("/services")
def public_services(db: Session = Depends(get_db)) -> dict:
    """Names of the services currently offered (admins can change them in Settings)."""
    return {"services": list(get_config(db).supported_services.values())}


@public.post("/chat/start")
def chat_start(request: Request, db: Session = Depends(get_db)) -> dict:
    _limit(request, "chat_start")
    conv = chat.start(db)
    db.commit()
    return chat.public_view(db, conv)


@public.get("/chat/{session_id}")
def chat_get(session_id: str, db: Session = Depends(get_db)) -> dict:
    return chat.public_view(db, _conv_or_404(db, session_id))


@public.post("/chat/{session_id}/message")
def chat_message(session_id: str, body: ChatMessageIn, request: Request, db: Session = Depends(get_db)) -> dict:
    limiter.check(client_key(request, "chat_msg"), 30)
    conv = _conv_or_404(db, session_id)
    try:
        out, lead_id = chat.turn(db, conv, body.message)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from None
    db.commit()
    if lead_id:
        dispatch(lead_id)
    return out


def _sse(event: str, data: object) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


@public.post("/chat/{session_id}/stream")
def chat_stream(session_id: str, body: ChatMessageIn, request: Request, db: Session = Depends(get_db)) -> StreamingResponse:
    """Same as /message, streamed as Server-Sent Events: `delta` events carry the reply text generated so
    far (display only); the final `done` event carries the validated reply, which replaces it."""
    limiter.check(client_key(request, "chat_msg"), 30)
    _conv_or_404(db, session_id)
    events: queue.Queue = queue.Queue()

    def work() -> None:
        s = SessionLocal()
        try:
            conv = chat.get(s, session_id)
            out, lead_id = chat.turn(s, conv, body.message, on_reply=lambda t: events.put(("delta", {"text": t})))
            s.commit()
            if lead_id:
                dispatch(lead_id)
            events.put(("done", out))
        except ValueError as e:
            s.rollback()
            events.put(("error", {"detail": str(e)}))
        except Exception:  # never leak internals to the public endpoint
            s.rollback()
            log.exception("chat stream failed")
            events.put(("error", {"detail": "Something went wrong. Please try again."}))
        finally:
            s.close()
            events.put(None)

    threading.Thread(target=work, name="chat-turn", daemon=True).start()

    def gen():
        while (item := events.get()) is not None:
            yield _sse(*item)

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"})


@public.post("/chat/{session_id}/handoff")
def chat_handoff(session_id: str, request: Request, db: Session = Depends(get_db)) -> dict:
    """Optional: the customer asks for a person. Flags the conversation for staff; nothing waits on it."""
    _limit(request, "capture")
    conv = _conv_or_404(db, session_id)
    out, lead_id = chat.request_human(db, conv)
    db.commit()
    if lead_id:
        dispatch(lead_id)
    return out


# ------------------------------------------------------- staff capture
Channel = Literal["sms_simulated", "email_simulated", "social_simulated", "message"]


class SimulatedIn(BaseModel):
    channel: Channel
    message: str = Field(min_length=1, max_length=5000)
    sender: str | None = Field(None, max_length=254, description="Synthetic sender (phone/email/handle)")
    subject: str | None = Field(None, max_length=200)


@staff.post("/simulate", status_code=202)
def simulate_channel(body: SimulatedIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    """Simulated SMS/email/social ingestion. No real messaging provider is connected."""
    text = body.message if not body.subject else f"Subject: {body.subject}\n{body.message}"
    form = {}
    if body.sender:
        if "@" in body.sender and body.channel == "email_simulated":
            form["email"] = body.sender
        elif body.channel == "sms_simulated":
            form["phone"] = body.sender
    try:
        lead = intake.create_inbound(db, source=body.channel, message=text, form=form or None,
                                     channel_meta={"simulated": True, "sender_handle": body.sender if body.channel == "social_simulated" else None},
                                     user_id=user.id)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from None
    db.commit()
    dispatch(lead.id, user.id)
    return {"lead_id": lead.id, "queued": True}


@staff.post("/import", status_code=202)
async def import_inbound(file: UploadFile = File(...), db: Session = Depends(get_db),
                         user: User = Depends(get_current_user)) -> dict:
    raw = await file.read(get_settings().max_upload_bytes + 1)
    try:
        rows = files.parse_records(raw, file.filename or "")
    except files.ImportError_ as e:
        raise HTTPException(status_code=422, detail=str(e)) from None
    source = "json_import" if (file.filename or "").lower().endswith(".json") else "csv_import"
    created, skipped = [], []
    for i, row in enumerate(rows, start=1):
        msg = files.message_of(row)
        if not msg:
            skipped.append({"row": i, "reason": "missing 'message' column/value"})
            continue
        form = {k: row.get(k) for k in ("customer_name", "email", "phone", "city", "state", "zip_code") if row.get(k)}
        try:
            lead = intake.create_inbound(db, source=source, message=msg, form=form or None,
                                         source_reference=str(row.get("id") or "")[:80] or None, user_id=user.id)
            created.append(lead.id)
        except ValueError as e:
            skipped.append({"row": i, "reason": str(e)})
    db.commit()
    for lid in created:
        dispatch(lid, user.id)
    return {"created": len(created), "lead_ids": created, "skipped": skipped}


@staff.post("/demo-dataset", status_code=202)
def load_demo_inbound(limit: int = 30, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    """Queue the synthetic *demonstration* inbound dataset (never the evaluation set)."""
    path = get_settings().sample_data_dir / "inbound_demo.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Demo dataset not found. Run scripts/generate_synthetic_data.py")
    records = json.loads(path.read_text(encoding="utf-8"))["records"][: max(1, min(limit, 200))]
    created = []
    for r in records:
        lead = intake.create_inbound(db, source="demo_dataset", message=r["message"], form=r.get("form"),
                                     source_reference=r["id"], user_id=user.id,
                                     channel_meta={"original_channel": r.get("channel")})
        created.append(lead.id)
    db.commit()
    for lid in created:
        dispatch(lid, user.id)
    return {"created": len(created), "lead_ids": created}
