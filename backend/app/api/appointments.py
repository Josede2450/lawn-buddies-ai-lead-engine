"""Staff view of the visits booked by the assistant. Authentication required."""
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.serializers import iso
from app.core.database import get_db
from app.models import Appointment, User
from app.security.deps import get_current_user
from app.services import audit, scheduling

router = APIRouter(prefix="/api/appointments", tags=["appointments"])


def _out(a: Appointment) -> dict:
    return {"id": a.id, "reference": f"APT-{a.id:05d}", "starts_at": a.starts_at,
            "when": scheduling.when_label(a.starts_at), "customer_name": a.customer_name, "contact": a.contact,
            "service": a.service, "location": a.location, "frequency": a.frequency, "status": a.status,
            "lead_id": a.lead_id, "created_at": iso(a.created_at), "is_synthetic": a.is_synthetic}


@router.get("")
def list_appointments(db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    """All appointments, soonest first. `upcoming` counts booked visits that haven't started yet."""
    rows = db.scalars(select(Appointment).order_by(Appointment.starts_at, Appointment.id).limit(500)).all()
    now = datetime.now().strftime("%Y-%m-%dT%H:%M")
    upcoming = [a for a in rows if a.status == "booked" and a.starts_at >= now]
    return {"items": [_out(a) for a in rows], "upcoming": len(upcoming), "now": now}


class AppointmentUpdate(BaseModel):
    status: Literal["booked", "completed", "cancelled"]


@router.patch("/{appointment_id}")
def update_appointment(appointment_id: int, body: AppointmentUpdate, db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)) -> dict:
    a = db.get(Appointment, appointment_id)
    if not a:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if body.status == "booked" and a.status != "booked" and scheduling.taken(db, a.starts_at, ignore_id=a.id):
        raise HTTPException(status_code=409, detail="That time has since been booked by someone else")
    a.status = body.status
    audit.log(db, "appointment_status_changed", user_id=user.id, entity_type="appointment", entity_id=a.id,
              lead_id=a.lead_id, status=a.status)
    db.commit()
    return _out(a)
