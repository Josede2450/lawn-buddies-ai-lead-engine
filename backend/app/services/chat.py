"""Autonomous conversational lead capture (Agent 4 orchestration).

The assistant answers customers on its own; no human approves a reply and there is
no "submit" step. As soon as a conversation contains a real request (a service need
or a contact detail) the service creates an inbound lead from it, and keeps that lead
in sync as the customer adds details. Each time the captured facts change, the lead
is re-queued for the normal pipeline (extraction, classification, grounding, dedupe,
scoring, follow-up draft). The customer never sees scores or classifications.

Booking is also automatic and decided by code (services/scheduling.py): once the
service, an in-area location, a name and a contact are known, the assistant asks for a
day and time, checks it against office hours and existing visits, and books it.
"""
from __future__ import annotations

import json
import re
import secrets
from collections.abc import Callable
from datetime import date, datetime, time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents import conversation as conversation_agent
from app.agents.llm import LLMClient, get_llm
from app.core.business import UNSUPPORTED_SERVICES, corrected_category
from app.models import Appointment, Conversation, Lead, utcnow
from app.rag import store as rag
from app.scoring.service_area import check_service_area
from app.security.sanitize import clean_text
from app.services import audit, intake, scheduling, worker
from app.services.app_config import BusinessConfig, get_config
from app.services.grounding import ground_fields, pattern_contacts
from app.services.pipeline import record_run

GREETING = ("Hi! I'm the Lawn Buddies AI assistant — a demonstration prototype, so please use made-up details. "
            "How can I help with your yard?")

CHECKLIST = [
    ("requested_service", "the service needed", lambda f: f.get("requested_service") or f.get("service_category")),
    ("location", "town or ZIP code of the property", lambda f: f.get("city") or f.get("zip_code")),
    ("customer_name", "their name", lambda f: f.get("customer_name")),
    ("contact", "an email address or phone number", lambda f: f.get("email") or f.get("phone")),
    ("visit_time", "the day and time they want us to visit", lambda f: f.get("visit_date") and f.get("visit_time")),
    ("frequency", "one-time or recurring service (and how often)", lambda f: f.get("frequency")),
]
_CHANGE_WORDS = re.compile(r"resched|\bchange\b|\bmove\b|\binstead\b|\bactually\b|different (day|time)|make it|can we do", re.I)
# The model sometimes claims it booked a visit. Only code books, so such a claim is replaced when nothing exists.
_CLAIMS_BOOKED = re.compile(
    r"\b(?:i|we)(?:['’]ve| have)?\s+(?:now\s+|just\s+|already\s+)?(?:booked|scheduled|confirmed)\s+(?:your|you|the|a|an|that|it)\b"
    r"|\b(?:i|we)(?:['’]ll| will|['’]m| am|['’]re| are)\s+(?:now\s+|just\s+|going to\s+|go ahead and\s+)?"
    r"(?:book|schedul|confirm)\w*\s+(?:your|you|the|a|an|that|it|this)\b"
    r"|\byou(?:['’]re| are)\s+(?:now\s+|all\s+)?(?:booked|scheduled)\b"
    r"|\b(?:visit|appointment|service|booking|mowing)\b[^.?!]{0,60}?\b(?:is|has been)\s+(?:now\s+)?(?:booked|scheduled|confirmed)\b",
    re.I)
MAX_TURNS = 30
FORM_FIELDS = {"customer_name", "email", "phone", "city", "state", "zip_code", "requested_service", "frequency",
               "requested_date", "property_type", "budget"}
FREQUENCIES = {"one_time", "weekly", "biweekly", "monthly", "seasonal"}

HANDOFF_WITH_CONTACT = ("Thanks — I've asked our team to contact you personally, using the details you shared. "
                        "Meanwhile I'm still here if you have other questions.")
HANDOFF_NO_CONTACT = ("Happy to get a person involved — I've flagged this conversation for our team. "
                      "What's the best email or phone number for them to reach you? (Please use made-up details in this demo.)")
OUT_OF_AREA_NOTE = ("Sorry, we're currently only operating in New Jersey, so we can't service that location. "
                    "If the property is in New Jersey, what's its 5-digit ZIP code?")
# A message that is just a ZIP code (optionally "zip is ...") is read by code, not left to the model.
_ZIP_REPLY = re.compile(r"^\s*(?:(?:my\s+)?zip(?:\s*code)?(?:\s+is)?\s*:?\s*)?(\d{5})\s*[.!]?\s*$", re.I)
SYSTEM_ERROR = ("Sorry — I can't answer right now because the AI model is unavailable. Your message is saved; "
                "please try again in a moment.")


def still_needed(captured: dict) -> list[str]:
    return [label for _, label, has in CHECKLIST if not has(captured)]


def _has_contact(captured: dict) -> bool:
    return bool(captured.get("email") or captured.get("phone"))


def _has_need(captured: dict) -> bool:
    return bool(captured.get("requested_service") or captured.get("service_category"))


def appointment_public(a: Appointment) -> dict:
    return {"reference": f"APT-{a.id:05d}", "starts_at": a.starts_at, "when": scheduling.when_label(a.starts_at),
            "name": a.customer_name, "service": a.service, "location": a.location, "contact": a.contact,
            "status": a.status}


def current_appointment(db: Session, conv: Conversation) -> Appointment | None:
    return db.scalar(select(Appointment).where(Appointment.conversation_id == conv.id,
                                               Appointment.status == "booked").order_by(Appointment.id.desc()))


def upcoming_appointments(db: Session, session_ids: list[str]) -> list[dict]:
    """Booked visits still ahead, for the chats whose secret session ids the caller holds."""
    now = datetime.now().strftime("%Y-%m-%dT%H:%M")
    rows = db.execute(
        select(Appointment, Conversation.session_id)
        .join(Conversation, Conversation.id == Appointment.conversation_id)
        .where(Conversation.session_id.in_(session_ids), Appointment.status == "booked", Appointment.starts_at >= now)
        .order_by(Appointment.starts_at)
    ).all()
    return [{**appointment_public(a), "session_id": sid} for a, sid in rows]


def public_view(db: Session, conv: Conversation) -> dict:
    """What the customer may see: their transcript, a reference and their own appointment.
    No captured fields, scores or statuses."""
    appt = current_appointment(db, conv)
    return {"session_id": conv.session_id, "messages": conv.messages or [], "status": conv.status,
            "reference": f"LB-{conv.lead_id:05d}" if conv.lead_id else None,
            "appointment": appointment_public(appt) if appt else None}


def start(db: Session) -> Conversation:
    conv = Conversation(session_id=secrets.token_urlsafe(24),
                        messages=[{"role": "assistant", "content": GREETING, "kind": "static_greeting", "at": utcnow().isoformat()}],
                        captured_fields={}, status="active")
    db.add(conv)
    db.flush()
    audit.log(db, "chat_started", entity_type="conversation", entity_id=conv.id)
    return conv


def get(db: Session, session_id: str) -> Conversation | None:
    return db.scalar(select(Conversation).where(Conversation.session_id == session_id))


# ----------------------------------------------------------- lead sync
def sync_lead(db: Session, conv: Conversation, facts_changed: bool) -> int | None:
    """Create or update the conversation's lead. Returns a lead id to queue for processing, or None.

    A lead is created once the customer has stated a need or a contact detail (or asked for a person).
    It is re-queued only when the captured facts changed, so plain Q&A turns don't re-run the pipeline.
    """
    captured = conv.captured_fields or {}
    customer_msgs = [m["content"] for m in conv.messages if m["role"] == "customer"]
    if not customer_msgs:
        return None
    human = conv.status == "human_requested"
    if conv.lead_id is None and not (_has_need(captured) or _has_contact(captured) or human):
        return None
    form = {k: v for k, v in captured.items() if k in FORM_FIELDS and v not in (None, "")}
    if form.get("frequency") not in (None, *FREQUENCIES):
        form.pop("frequency")
    channel = {"conversation_session": conv.session_id[:8] + "…", "human_requested": human}
    if appt := current_appointment(db, conv):
        channel["appointment"] = scheduling.when_label(appt.starts_at)
    message = "\n".join(customer_msgs)

    lead = db.get(Lead, conv.lead_id) if conv.lead_id else None
    if lead is None:
        lead = intake.create_inbound(db, source="chat", message=message, form=form, channel_meta=channel)
        conv.lead_id = lead.id
        audit.log(db, "chat_lead_captured", entity_type="conversation", entity_id=conv.id, lead_id=lead.id)
        return lead.id
    if not intake.refresh_inbound(db, lead, message=message, form=form, channel_meta=channel):
        return None
    if not facts_changed:
        return None  # transcript text updated; analysis is refreshed on the next turn that adds facts
    audit.log(db, "chat_lead_updated", entity_type="lead", entity_id=lead.id, conversation_id=conv.id)
    if lead.processing_status == "queued":
        return None  # already waiting in the queue; the worker reads the latest text when it gets there
    lead.processing_status = "queued"
    return lead.id


# ------------------------------------------------------- streaming helper
_REPLY_KEY = re.compile(r'"reply"\s*:\s*"')
_ESCAPES = {"n": "\n", "t": "\t", '"': '"', "\\": "\\", "/": "/", "b": "", "f": "", "r": ""}


def partial_reply(raw: str) -> str | None:
    """Decode the (possibly unfinished) "reply" string from a JSON object that is still being generated."""
    m = _REPLY_KEY.search(raw)
    if not m:
        return None
    out: list[str] = []
    i = m.end()
    while i < len(raw):
        ch = raw[i]
        if ch == '"':
            break
        if ch == "\\":
            if i + 1 >= len(raw):
                break
            nxt = raw[i + 1]
            if nxt == "u":
                try:
                    out.append(chr(int(raw[i + 2:i + 6], 16)))
                except ValueError:
                    break
                i += 6
                continue
            out.append(_ESCAPES.get(nxt, nxt))
            i += 2
            continue
        out.append(ch)
        i += 1
    return "".join(out)


# -------------------------------------------------------------- booking
def _area(captured: dict, cfg: BusinessConfig):
    return check_service_area(captured.get("city"), captured.get("state"), captured.get("zip_code"),
                              cfg.service_area, cfg.service_state)


def booking_missing(captured: dict, cfg: BusinessConfig) -> list[str]:
    """What still blocks a booking, apart from the day and time."""
    missing = []
    category = captured.get("service_category")
    if not _has_need(captured) or category in UNSUPPORTED_SERVICES:
        missing.append("service")
    if _area(captured, cfg).status != "in_area":
        missing.append("location")
    if not captured.get("customer_name"):
        missing.append("name")
    if not _has_contact(captured):
        missing.append("contact")
    return missing


def not_booked_message(captured: dict, cfg: BusinessConfig) -> str:
    """Tell the customer plainly that nothing is booked yet, and what is still needed."""
    missing = booking_missing(captured, cfg)
    status = _area(captured, cfg).status
    if status == "out_of_area":
        return OUT_OF_AREA_NOTE
    category = captured.get("service_category")
    if category in UNSUPPORTED_SERVICES:
        label = UNSUPPORTED_SERVICES[category].split(" / ")[0].lower()
        return (f"Your visit isn't booked yet: we don't offer {label}. "
                "Which of our services would you like instead (for example mowing, cleanup or mosquito and tick control)?")
    if "location" in missing and status == "conflict":
        return "Your visit isn't booked yet: that town and ZIP code don't match. Could you check the 5-digit ZIP code?"
    wording = {"service": "the service you need", "location": "your town or 5-digit ZIP code",
               "name": "your name", "contact": "a phone number or email"}
    needs = [wording[m] for m in missing] or ["the day and time you'd like"]
    listed = needs[0] if len(needs) == 1 else f"{', '.join(needs[:-1])} and {needs[-1]}"
    return f"Your visit isn't booked yet. I still need {listed}."


def _visit(captured: dict) -> tuple[date | None, time | None]:
    d, t = captured.get("visit_date"), captured.get("visit_time")
    return (date.fromisoformat(d) if d else None), (time.fromisoformat(t) if t else None)


def _location(captured: dict) -> str:
    return " ".join(str(v) for v in (captured.get("city"), captured.get("zip_code")) if v)[:160]


def _confirmation(db: Session, appt: Appointment, moved: bool = False) -> dict:
    first = appt.customer_name.split()[0]
    lead_in = f"Done, {first} — I've moved your visit to" if moved else f"You're booked, {first}! Your visit is set for"
    return {"kind": "booking_confirmation", "appointment": appointment_public(appt),
            "content": f"{lead_in} {scheduling.when_label(appt.starts_at)} ({appt.service.lower()} in {appt.location}). "
                       "If you need a different time, just tell me."}


def book(db: Session, conv: Conversation, captured: dict, cfg: BusinessConfig, message: str,
         now: datetime, facts_changed: bool) -> dict | None:
    """Decide the booking step for this turn. Returns reply overrides, or None to keep the AI's answer.

    `append` in the result means: the customer asked something else, so keep the AI's answer and
    add the booking question after it.
    """
    new_date, new_time = scheduling.parse_visit(message, now.date())
    appt = current_appointment(db, conv)

    if appt:  # reschedule only on a clear request: a change word, or a complete new day + time
        if not (new_date or new_time) or not (_CHANGE_WORDS.search(message) or (new_date and new_time)):
            return None
        old = datetime.fromisoformat(appt.starts_at)
        d, t = new_date or old.date(), new_time or old.time()
        if scheduling.slot_key(d, t) == appt.starts_at:
            return None
        if problem := scheduling.slot_problem(db, d, t, now, ignore_id=appt.id):
            return {"content": f"Sorry — {problem} Your visit is still set for {scheduling.when_label(appt.starts_at)}. "
                               "Would one of these work instead?", "slots": scheduling.suggest_slots(db, now, d)}
        appt.starts_at = scheduling.slot_key(d, t)
        captured["requested_date"] = scheduling.when_label(appt.starts_at)
        audit.log(db, "appointment_rescheduled", entity_type="appointment", entity_id=appt.id, lead_id=appt.lead_id)
        return _confirmation(db, appt, moved=True)

    if booking_missing(captured, cfg):
        return None
    d, t = _visit(captured)
    append = "?" in message and not (new_date or new_time or facts_changed)
    thanks = f"Thanks, {captured['customer_name'].split()[0]}! "

    if d and (problem := scheduling.day_problem(d, now)):
        captured.pop("visit_date")
        return {"content": f"Sorry — {problem} What other day works? We visit {scheduling.HOURS_TEXT}.",
                "slots": scheduling.suggest_slots(db, now)}
    if d and t:
        if problem := scheduling.slot_problem(db, d, t, now):
            captured.pop("visit_time")
            return {"content": f"Sorry — {problem} What other time works?",
                    "slots": scheduling.suggest_slots(db, now, d)}
        appt = Appointment(
            conversation_id=conv.id, lead_id=conv.lead_id, starts_at=scheduling.slot_key(d, t),
            customer_name=captured["customer_name"][:120], contact=str(captured.get("phone") or captured.get("email"))[:254],
            service=str(cfg.supported_services.get(captured.get("service_category"))
                        or captured.get("requested_service") or "Lawn care").split(" (")[0][:120],
            location=_location(captured), frequency=captured.get("frequency"),
        )
        db.add(appt)
        db.flush()
        captured["requested_date"] = scheduling.when_label(appt.starts_at)
        audit.log(db, "appointment_booked", entity_type="appointment", entity_id=appt.id, conversation_id=conv.id)
        return _confirmation(db, appt)
    if d:
        return {"content": f"{thanks}{scheduling.day_label(d)} it is. What time works best?",
                "slots": scheduling.suggest_slots(db, now, d), "append": append}
    ask = (f"What day and time would you like us to come out? We visit {scheduling.HOURS_TEXT}."
           if not t else f"What day would you like us to come out at {scheduling.time_label(t)}?")
    return {"content": ask if append else thanks + ask, "slots": scheduling.suggest_slots(db, now), "append": append}


# ---------------------------------------------------------------- turns
def turn(db: Session, conv: Conversation, message: str, llm: LLMClient | None = None,
         on_reply: Callable[[str], None] | None = None) -> tuple[dict, int | None]:
    """One customer message -> one assistant reply. Returns (public result, lead id to queue or None)."""
    text = clean_text(message, 1000)
    if not text:
        raise ValueError("Message is empty")
    worker.note_chat_activity()  # pause background lead processing so this reply gets the local model
    if len(conv.messages) >= MAX_TURNS * 2:
        raise ValueError("This conversation has reached its length limit. Please start a new chat.")

    msgs = list(conv.messages) + [{"role": "customer", "content": text, "at": utcnow().isoformat()}]
    customer_text = "\n".join(m["content"] for m in msgs if m["role"] == "customer")
    transcript = "\n".join(f"{'Customer' if m['role'] == 'customer' else 'Assistant'}: {m['content']}"
                           for m in msgs[-12:] if m.get("kind") != "system_error")
    captured = dict(conv.captured_fields or {})
    before = dict(captured)

    cfg = get_config(db)
    now = datetime.now()
    area = _area(captured, cfg)
    appt = current_appointment(db, conv)
    # Day/time and contact details are read by code, so they don't depend on the model noticing them.
    said_date, said_time = scheduling.parse_visit(text, now.date())
    if said_date:
        captured["visit_date"] = said_date.isoformat()
    if said_time:
        captured["visit_time"] = said_time.strftime("%H:%M")
    for k, v in pattern_contacts(text).items():
        captured[k] = v
    said_zip = _ZIP_REPLY.match(text)
    if said_zip:
        captured["zip_code"] = said_zip.group(1)
        captured.pop("city", None)  # an earlier town may not belong to this ZIP
        captured.pop("state", None)
    # When code is likely to write this reply (booking step), don't stream model text that gets replaced.
    code_reply_likely = bool(said_zip) or (appt is None and "?" not in text and len(booking_missing(captured, cfg)) <= 1)
    retrieval = rag.search(db, text, k=3)

    last_sent = [""]

    def stream_reply(raw: str) -> None:
        part = partial_reply(raw)
        if part and part != last_sent[0]:
            last_sent[0] = part
            on_reply(part)

    result = conversation_agent.run(
        transcript=transcript, captured_json=json.dumps(captured), still_needed=still_needed(captured),
        service_area_line=f"{area.status} — {area.explanation}", context_block=rag.context_block(retrieval, 1800),
        request_saved=conv.lead_id is not None, llm=llm or get_llm(cfg.model),
        appointment_line=f"booked for {scheduling.when_label(appt.starts_at)}" if appt else "not booked yet",
        on_partial=stream_reply if on_reply and not code_reply_likely else None,
    )
    corrections: list[dict] = []
    if result.ok:
        new_vals = {k: v for k, v in result.output.captured.model_dump().items() if v not in (None, "")}
        grounded, corrections = ground_fields(new_vals, customer_text)
        for k, v in grounded.items():
            if v not in (None, ""):
                captured[k] = v
        # The small model often files mosquito/tick, fertilization or aeration requests under an unsupported category.
        fixed = corrected_category(captured.get("service_category"), f"{captured.get('requested_service') or ''} {text}")
        if fixed:
            captured["service_category"] = fixed
        answer = result.output.reply.strip()[:800]
        # The model was told the area status from *before* this message. If this message is what put the
        # property outside New Jersey, code says so itself instead of using the model's answer.
        area_now = _area(captured, cfg)
        if area_now.status == "out_of_area" and (said_zip or area.status != "out_of_area"):
            answer = OUT_OF_AREA_NOTE
        reply = {"role": "assistant", "content": answer, "kind": "ai",
                 "sources": [r.doc_id for r in retrieval.results], "at": utcnow().isoformat()}
    else:
        reply = {"role": "assistant", "kind": "system_error", "at": utcnow().isoformat(), "content": SYSTEM_ERROR}
    record_run(db, result, conversation_id=conv.id,
               extra_details=[f"grounding removed {len(corrections)} value(s)"] if corrections else None)

    booked_before = appt.starts_at if appt else None
    if result.ok:
        step = book(db, conv, captured, cfg, text, now, facts_changed=captured != before)
        if step:
            if step.pop("append", False):
                step["content"] = f"{reply['content']}\n\n{step['content']}"
            reply = {**reply, "kind": "ai", **step}
        if not current_appointment(db, conv):
            if _CLAIMS_BOOKED.search(reply["content"]):
                reply["content"] = step["content"] if step else not_booked_message(captured, cfg)
            elif not step and (said_date or said_time) and booking_missing(captured, cfg):
                # They picked a day or time but something else still blocks the booking: say so.
                reply["content"] = not_booked_message(captured, cfg)

    msgs.append(reply)
    conv.messages = msgs
    conv.captured_fields = captured
    appt = current_appointment(db, conv)
    if conv.status != "human_requested":
        conv.status = "complete" if appt else "active"
    booking_changed = (appt.starts_at if appt else None) != booked_before
    dispatch_id = sync_lead(db, conv, facts_changed=captured != before or booking_changed)
    if appt and conv.lead_id:
        appt.lead_id = conv.lead_id
        lead = db.get(Lead, conv.lead_id)
        if lead and lead.pipeline_status == "new":
            lead.pipeline_status = "estimate_scheduled"
    return {"reply": reply, "ai_ok": result.ok, **public_view(db, conv)}, dispatch_id


def request_human(db: Session, conv: Conversation) -> tuple[dict, int | None]:
    """Customer asked for a person. Flags the conversation (and its lead) for staff; the AI keeps working."""
    already = conv.status == "human_requested"
    conv.status = "human_requested"
    captured = conv.captured_fields or {}
    notice = {"role": "assistant", "kind": "handoff_notice", "at": utcnow().isoformat(),
              "content": HANDOFF_WITH_CONTACT if _has_contact(captured) else HANDOFF_NO_CONTACT}
    conv.messages = [*conv.messages, notice]
    if not already:
        audit.log(db, "chat_handoff_requested", entity_type="conversation", entity_id=conv.id, lead_id=conv.lead_id)
    dispatch_id = sync_lead(db, conv, facts_changed=not already)
    return {"reply": notice, "ai_ok": True, **public_view(db, conv)}, dispatch_id
