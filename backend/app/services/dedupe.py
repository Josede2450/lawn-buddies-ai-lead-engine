"""Deterministic duplicate detection.

Signals (any one is enough): same normalized email, same phone digits,
same business name + ZIP (outbound), or near-identical message text (inbound only).
A duplicate is flagged and linked to the original — never silently dropped.
"""
from __future__ import annotations

import re
from difflib import SequenceMatcher

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Lead


def norm_email(e: str | None) -> str | None:
    return e.strip().lower() if e else None


def norm_phone(p: str | None) -> str | None:
    if not p:
        return None
    d = re.sub(r"\D", "", p)
    return d[-10:] if len(d) >= 7 else None


def norm_text(t: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", "", t.lower())).strip()


def find_duplicate(db: Session, lead: Lead, text_threshold: float = 0.93) -> tuple[Lead | None, str | None]:
    base = select(Lead).where(Lead.id != lead.id, Lead.lead_type == lead.lead_type, Lead.id < (lead.id or 10**12))

    email = norm_email(lead.email)
    phone = norm_phone(lead.phone)
    conds = []
    if email:
        conds.append(Lead.email == email)
    if phone:
        conds.append(Lead.phone.like(f"%{phone[-7:]}"))
    if conds:
        for cand in db.scalars(base.where(or_(*conds)).order_by(Lead.id)).all():
            if email and norm_email(cand.email) == email:
                return cand, "same email address"
            if phone and norm_phone(cand.phone) == phone:
                return cand, "same phone number"

    if lead.lead_type == "outbound" and lead.business_name:
        bn = norm_text(lead.business_name)
        for cand in db.scalars(base.where(Lead.business_name.is_not(None))).all():
            if norm_text(cand.business_name or "") == bn and (cand.zip_code == lead.zip_code or not lead.zip_code):
                return cand, "same business name and ZIP"

    # Text similarity only for customer-written messages. Directory descriptions are short and
    # templated by category, so different businesses would match each other (found in browser testing:
    # 26 of 50 demo prospects were falsely flagged before this guard).
    if lead.lead_type != "inbound":
        return None, None
    msg = norm_text(lead.original_message)
    if len(msg) >= 25:
        recent = db.scalars(base.order_by(Lead.id.desc()).limit(500)).all()
        for cand in recent:
            other = norm_text(cand.original_message)
            if abs(len(other) - len(msg)) > 0.2 * len(msg):
                continue
            if SequenceMatcher(None, msg, other).ratio() >= text_threshold:
                return cand, "near-identical message text"
    return None, None
