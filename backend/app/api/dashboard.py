"""Dashboard statistics — every number is computed from the database at request time."""
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.serializers import audit_out, lead_summary
from app.core.database import get_db
from app.models import AuditLog, Lead, User
from app.security.deps import get_current_user

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


def _group(db: Session, col, *where) -> dict:
    q = select(col, func.count(Lead.id)).group_by(col)
    for w in where:
        q = q.where(w)
    return {(k or "unknown"): v for k, v in db.execute(q).all()}


@router.get("")
def dashboard(db: Session = Depends(get_db), _: User = Depends(get_current_user), days: int = 14) -> dict:
    total = db.scalar(select(func.count(Lead.id))) or 0
    by_type = _group(db, Lead.lead_type)
    by_status = _group(db, Lead.qualification_status)
    by_priority = _group(db, Lead.priority, Lead.qualification_status.in_(["qualified", "needs_review"]))
    by_source = _group(db, Lead.source)
    by_service = _group(db, Lead.service_category, Lead.processing_status == "processed")
    by_processing = _group(db, Lead.processing_status)

    since = datetime.now(UTC) - timedelta(days=days - 1)
    day_col = func.date(Lead.created_at)
    trend_rows = db.execute(
        select(day_col, Lead.lead_type, func.count(Lead.id)).where(Lead.created_at >= since.replace(hour=0, minute=0))
        .group_by(day_col, Lead.lead_type)
    ).all()
    trend: dict[str, dict] = {}
    for i in range(days):
        d = (since + timedelta(days=i)).date().isoformat()
        trend[d] = {"date": d, "inbound": 0, "outbound": 0}
    for d, t, n in trend_rows:
        if d in trend:
            trend[d][t] = n

    top = db.scalars(select(Lead).where(Lead.qualification_status == "qualified", Lead.lead_type == "inbound")
                     .order_by(Lead.lead_score.desc(), Lead.id.desc()).limit(5)).all()
    recent = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(12)).all()
    return {
        "totals": {
            "total": total,
            "inbound": by_type.get("inbound", 0),
            "outbound": by_type.get("outbound", 0),
            "hot": by_priority.get("hot", 0),
            "warm": by_priority.get("warm", 0),
            "cold": by_priority.get("cold", 0),
            "needs_review": by_status.get("needs_review", 0),
            "disqualified": by_status.get("disqualified", 0),
            "spam": by_status.get("spam", 0),
            "existing_customer": by_status.get("existing_customer", 0),
            "processing_failed": by_status.get("processing_failed", 0),
            "in_queue": by_processing.get("queued", 0) + by_processing.get("processing", 0),
        },
        "by_source": by_source,
        "by_service": by_service,
        "by_status": by_status,
        "trend": list(trend.values()),
        "top_leads": [lead_summary(lead) for lead in top],
        "recent_activity": [audit_out(a) for a in recent],
    }
