"""Audit logging with safe metadata only (ids, field names, counts — no message text or contact data)."""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import AuditLog

_FORBIDDEN_KEYS = {"email", "phone", "message", "original_message", "password", "token", "customer_name", "draft"}


def log(db: Session, action: str, user_id: int | None = None, entity_type: str | None = None,
        entity_id: int | str | None = None, **metadata) -> None:
    safe = {k: v for k, v in metadata.items() if k not in _FORBIDDEN_KEYS}
    db.add(AuditLog(user_id=user_id, action=action, entity_type=entity_type,
                    entity_id=str(entity_id) if entity_id is not None else None, safe_metadata=safe or None))
