"""Lead intake: validate/sanitize, persist the original immediately, then queue AI processing.

Persisting before any AI call guarantees the customer's original message is
never lost, even if Ollama is down or processing crashes.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Lead
from app.security.sanitize import clean_text
from app.services import audit

INBOUND_SOURCES = {"web_form", "chat", "message", "sms_simulated", "email_simulated", "social_simulated",
                   "csv_import", "json_import", "demo_dataset"}
OUTBOUND_SOURCES = {"directory_import", "directory_demo", "manual_prospect"}


def create_inbound(db: Session, *, source: str, message: str, form: dict | None = None, channel_meta: dict | None = None,
                   source_reference: str | None = None, user_id: int | None = None, is_synthetic: bool = True) -> Lead:
    if source not in INBOUND_SOURCES:
        raise ValueError(f"Unknown inbound source '{source}'")
    s = get_settings()
    msg = clean_text(message, s.max_message_chars)
    if not msg:
        raise ValueError("Message is empty")
    lead = Lead(
        lead_type="inbound", source=source, source_reference=source_reference, original_message=msg,
        raw_payload={"form": clean_form(form) or None, "channel": channel_meta or None},
        processing_status="queued", qualification_status="pending", is_synthetic=is_synthetic,
    )
    db.add(lead)
    db.flush()
    audit.log(db, "lead_created", user_id=user_id, entity_type="lead", entity_id=lead.id, source=source,
              lead_type="inbound")
    return lead


def clean_form(form: dict | None) -> dict:
    return {k: clean_text(str(v), 300) for k, v in (form or {}).items() if v not in (None, "")}


def refresh_inbound(db: Session, lead: Lead, *, message: str, form: dict | None, channel_meta: dict | None) -> bool:
    """Update a chat lead with the conversation so far. Returns True if anything changed.
    Staff edits live in manual_overrides and are re-applied by the pipeline, so they survive this."""
    msg = clean_text(message, get_settings().max_message_chars)
    payload = {"form": clean_form(form) or None, "channel": channel_meta or None}
    if not msg or (msg == lead.original_message and payload == (lead.raw_payload or {})):
        return False
    lead.original_message = msg
    lead.raw_payload = payload
    return True


def create_outbound(db: Session, *, source: str, record: dict, source_reference: str | None = None,
                    user_id: int | None = None, is_synthetic: bool = True) -> Lead:
    if source not in OUTBOUND_SOURCES:
        raise ValueError(f"Unknown outbound source '{source}'")
    clean = {k: clean_text(str(v), 1500) for k, v in record.items() if v not in (None, "") and not isinstance(v, (dict, list))}
    if not clean.get("business_name"):
        raise ValueError("Directory record needs a business_name")
    summary = f"{clean.get('business_name')} — {clean.get('category', 'business')}. {clean.get('description', '')}".strip()
    lead = Lead(
        lead_type="outbound", source=source, source_reference=source_reference, original_message=summary[:5000],
        business_name=clean.get("business_name"), raw_payload={"record": clean},
        processing_status="queued", qualification_status="pending", is_synthetic=is_synthetic,
    )
    db.add(lead)
    db.flush()
    audit.log(db, "prospect_created", user_id=user_id, entity_type="lead", entity_id=lead.id, source=source,
              lead_type="outbound")
    return lead
