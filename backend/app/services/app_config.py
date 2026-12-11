"""Effective runtime configuration = code defaults + admin overrides (app_settings table)."""
from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core import business
from app.core.config import get_settings
from app.models import AppSetting


@dataclass
class BusinessConfig:
    supported_services: dict[str, str]
    service_area: dict[str, list[str]]
    service_state: str
    inbound_weights: dict[str, int]
    outbound_weights: dict[str, int]
    thresholds: dict[str, int]
    model: str

    @property
    def supported_set(self) -> set[str]:
        return set(self.supported_services)


DEFAULTS = {
    "supported_services": business.SUPPORTED_SERVICES,
    "service_area": business.SERVICE_AREA,
    "inbound_weights": business.INBOUND_WEIGHTS,
    "outbound_weights": business.OUTBOUND_WEIGHTS,
    "thresholds": business.PRIORITY_THRESHOLDS,
}


def _get(db: Session, key: str):
    row = db.get(AppSetting, key)
    return row.value if row else None


def get_config(db: Session) -> BusinessConfig:
    s = get_settings()
    vals = {k: (_get(db, k) or v) for k, v in DEFAULTS.items()}
    model = _get(db, "model") or {"name": s.ollama_model}
    return BusinessConfig(
        supported_services=dict(vals["supported_services"]),
        service_area=dict(vals["service_area"]),
        service_state=business.SERVICE_STATE,
        inbound_weights=dict(vals["inbound_weights"]),
        outbound_weights=dict(vals["outbound_weights"]),
        thresholds=dict(vals["thresholds"]),
        model=model["name"],
    )


def set_value(db: Session, key: str, value) -> None:
    row = db.get(AppSetting, key)
    if row:
        row.value = value
    else:
        db.add(AppSetting(key=key, value=value))


def reset_value(db: Session, key: str) -> None:
    row = db.get(AppSetting, key)
    if row:
        db.delete(row)
