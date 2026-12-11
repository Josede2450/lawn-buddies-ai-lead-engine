from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.api.capture import dispatch
from app.api.serializers import lead_detail, lead_summary
from app.core.database import get_db
from app.models import Lead, User
from app.security.deps import get_current_user
from app.services import audit, files
from app.services.pipeline import rescore_lead

router = APIRouter(prefix="/api/leads", tags=["leads"])

SORTABLE = {"created_at": Lead.created_at, "lead_score": Lead.lead_score, "priority": Lead.priority,
            "qualification_status": Lead.qualification_status, "source": Lead.source, "id": Lead.id}


def _filtered(q, *, search, lead_type, source, service, priority, status, pipeline_status, date_from, date_to):
    if lead_type:
        q = q.where(Lead.lead_type == lead_type)
    if source:
        q = q.where(Lead.source.in_(source.split(",")))
    if service:
        q = q.where(Lead.service_category.in_(service.split(",")))
    if priority:
        q = q.where(Lead.priority.in_(priority.split(",")))
    if status:
        q = q.where(Lead.qualification_status.in_(status.split(",")))
    if pipeline_status:
        q = q.where(Lead.pipeline_status.in_(pipeline_status.split(",")))
    if date_from:
        q = q.where(Lead.created_at >= date_from)
    if date_to:
        q = q.where(Lead.created_at <= date_to)
    if search:
        like = f"%{search.strip()[:100]}%"  # bound parameter — SQLAlchemy parameterizes it
        q = q.where(or_(Lead.customer_name.ilike(like), Lead.business_name.ilike(like), Lead.email.ilike(like),
                        Lead.city.ilike(like), Lead.original_message.ilike(like), Lead.requested_service.ilike(like)))
    return q


@router.get("")
def list_leads(
    db: Session = Depends(get_db), _: User = Depends(get_current_user),
    search: str | None = None, lead_type: Literal["inbound", "outbound"] | None = None,
    source: str | None = None, service: str | None = None, priority: str | None = None,
    status: str | None = None, pipeline_status: str | None = None,
    date_from: datetime | None = None, date_to: datetime | None = None,
    sort: str = "created_at", order: Literal["asc", "desc"] = "desc",
    page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100),
) -> dict:
    kw = dict(search=search, lead_type=lead_type, source=source, service=service, priority=priority, status=status,
              pipeline_status=pipeline_status, date_from=date_from, date_to=date_to)
    total = db.scalar(_filtered(select(func.count(Lead.id)), **kw))
    col = SORTABLE.get(sort, Lead.created_at)
    q = _filtered(select(Lead), **kw).order_by((asc if order == "asc" else desc)(col).nulls_last(), desc(Lead.id))
    rows = db.scalars(q.offset((page - 1) * page_size).limit(page_size)).all()
    return {"items": [lead_summary(r) for r in rows], "total": total, "page": page, "page_size": page_size}


@router.get("/export.csv")
def export_csv(
    db: Session = Depends(get_db), user: User = Depends(get_current_user),
    search: str | None = None, lead_type: Literal["inbound", "outbound"] | None = None,
    source: str | None = None, service: str | None = None, priority: str | None = None, status: str | None = None,
) -> Response:
    kw = dict(search=search, lead_type=lead_type, source=source, service=service, priority=priority, status=status,
              pipeline_status=None, date_from=None, date_to=None)
    rows = db.scalars(_filtered(select(Lead), **kw).order_by(Lead.id).limit(5000)).all()
    audit.log(db, "leads_exported", user_id=user.id, entity_type="lead", count=len(rows))
    db.commit()
    return Response(files.leads_to_csv(rows), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="lawn_buddies_leads_synthetic.csv"'})


def _get(db: Session, lead_id: int) -> Lead:
    lead = db.scalar(select(Lead).where(Lead.id == lead_id).options(
        selectinload(Lead.scoring_breakdown), selectinload(Lead.runs)))
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    return lead


@router.get("/{lead_id}")
def get_lead(lead_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    return lead_detail(_get(db, lead_id))


@router.get("/{lead_id}/status")
def lead_status(lead_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    lead = db.get(Lead, lead_id)
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    return {"id": lead.id, "processing_status": lead.processing_status, "qualification_status": lead.qualification_status}


CORRECTABLE = {
    "customer_name", "customer_type", "email", "phone", "requested_service", "service_category", "city", "state",
    "zip_code", "property_type", "property_count", "budget", "frequency", "requested_date", "urgency",
    "purchase_intent", "classification",
}


class LeadUpdate(BaseModel):
    pipeline_status: Literal["new", "contacted", "estimate_scheduled", "won", "lost", "closed"] | None = None
    assigned_user_id: int | None = None
    corrections: dict[str, str | int | None] | None = Field(None, description="Manual field corrections")
    note: str | None = Field(None, max_length=500)


@router.patch("/{lead_id}")
def update_lead(lead_id: int, body: LeadUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    lead = _get(db, lead_id)
    changed: list[str] = []
    if body.pipeline_status and body.pipeline_status != lead.pipeline_status:
        lead.pipeline_status = body.pipeline_status
        changed.append("pipeline_status")
    if body.assigned_user_id is not None:
        if body.assigned_user_id and not db.get(User, body.assigned_user_id):
            raise HTTPException(status_code=422, detail="Unknown user")
        lead.assigned_user_id = body.assigned_user_id or None
        changed.append("assigned_user_id")
    if body.corrections:
        bad = set(body.corrections) - CORRECTABLE
        if bad:
            raise HTTPException(status_code=422, detail=f"Fields not correctable: {sorted(bad)}")
        overrides = dict(lead.manual_overrides or {})
        for k, v in body.corrections.items():
            if k == "property_count" and v not in (None, ""):
                try:
                    v = int(v)
                except (TypeError, ValueError):
                    raise HTTPException(status_code=422, detail="property_count must be a number") from None
            overrides[k] = v if v != "" else None
        lead.manual_overrides = overrides
        rescore_lead(db, lead)  # deterministic re-score, no AI call
        changed += [f"corrected:{k}" for k in body.corrections]
    audit.log(db, "lead_updated", user_id=user.id, entity_type="lead", entity_id=lead.id, changed=changed)
    db.commit()
    db.refresh(lead)
    return lead_detail(_get(db, lead_id))


@router.post("/{lead_id}/reprocess", status_code=202)
def reprocess(lead_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    lead = _get(db, lead_id)
    lead.processing_status = "queued"
    audit.log(db, "lead_reprocess_requested", user_id=user.id, entity_type="lead", entity_id=lead.id)
    db.commit()
    dispatch(lead.id, user.id)
    return {"queued": True, "lead_id": lead.id}


@router.delete("/{lead_id}")
def delete_lead(lead_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    lead = _get(db, lead_id)
    db.delete(lead)  # cascades scoring breakdowns and AI run metadata
    audit.log(db, "lead_deleted", user_id=user.id, entity_type="lead", entity_id=lead_id)
    db.commit()
    return {"deleted": True}
