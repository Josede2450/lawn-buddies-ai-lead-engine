"""Outbound lead discovery over a synthetic business directory."""
import json

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.capture import dispatch
from app.core.config import get_settings
from app.core.database import get_db
from app.models import Lead, User
from app.security.deps import get_current_user
from app.services import demo_directory, files, intake

router = APIRouter(prefix="/api/discovery", tags=["lead discovery"])


def _queue_records(db: Session, records: list[dict], source: str, user: User) -> dict:
    created, skipped = [], []
    for i, rec in enumerate(records, start=1):
        try:
            lead = intake.create_outbound(db, source=source, record=rec,
                                          source_reference=str(rec.get("id") or "")[:80] or None, user_id=user.id)
            created.append(lead.id)
        except ValueError as e:
            skipped.append({"row": i, "reason": str(e)})
    db.commit()
    for lid in created:
        dispatch(lid, user.id)
    return {"created": len(created), "lead_ids": created, "skipped": skipped}


@router.post("/import", status_code=202)
async def import_directory(file: UploadFile = File(...), db: Session = Depends(get_db),
                           user: User = Depends(get_current_user)) -> dict:
    raw = await file.read(get_settings().max_upload_bytes + 1)
    try:
        rows = files.parse_records(raw, file.filename or "")
    except files.ImportError_ as e:
        raise HTTPException(status_code=422, detail=str(e)) from None
    return _queue_records(db, rows, "directory_import", user)


@router.get("/demo-directory")
def preview_demo_directory(_: User = Depends(get_current_user)) -> dict:
    path = get_settings().sample_data_dir / "business_directory_demo.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Demo directory not found")
    data = json.loads(path.read_text(encoding="utf-8"))
    return {"dataset": data.get("dataset"), "notice": data.get("notice"), "records": data["records"]}


@router.post("/demo-directory/load", status_code=202)
def load_demo_directory(limit: int = 50, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    path = get_settings().sample_data_dir / "business_directory_demo.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Demo directory not found")
    records = json.loads(path.read_text(encoding="utf-8"))["records"][: max(1, min(limit, 200))]
    return _queue_records(db, records, "directory_demo", user)


@router.post("/demo-directory/random", status_code=202)
def load_random_directory(count: int = 12, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    """Generate a fresh batch of fictional businesses and run discovery on them (different every call)."""
    records = demo_directory.generate(max(1, min(count, 50)))
    result = _queue_records(db, records, "directory_demo", user)
    result["businesses"] = [r["business_name"] for r in records]
    return result


class ProspectIn(BaseModel):
    business_name: str = Field(min_length=1, max_length=200)
    category: str | None = Field(None, max_length=80)
    description: str | None = Field(None, max_length=1500)
    address: str | None = Field(None, max_length=200)
    city: str | None = Field(None, max_length=80)
    state: str | None = Field(None, max_length=40)
    zip_code: str | None = Field(None, max_length=10)
    property_size: str | None = Field(None, max_length=120)
    contact_name: str | None = Field(None, max_length=120)
    phone: str | None = Field(None, max_length=40)


@router.post("/analyze", status_code=202)
def analyze_prospect(body: ProspectIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    """Analyze one new (synthetic) prospect record with the discovery agent."""
    return _queue_records(db, [body.model_dump()], "manual_prospect", user)


@router.post("/reprocess-failed", status_code=202)
def reprocess_failed(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    ids = db.scalars(select(Lead.id).where(Lead.lead_type == "outbound", Lead.processing_status == "failed")).all()
    for lid in ids:
        db.get(Lead, lid).processing_status = "queued"
    db.commit()
    for lid in ids:
        dispatch(lid, user.id)
    return {"queued": len(ids)}
