"""Settings (admin-only writes) and AI evaluation endpoints."""
import threading

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.agents.llm import ollama_status
from app.api.serializers import evaluation_out
from app.core.business import INBOUND_WEIGHTS, OUTBOUND_WEIGHTS, SUPPORTED_SERVICES, UNSUPPORTED_SERVICES
from app.core.config import get_settings
from app.core.database import SessionLocal, get_db
from app.models import AIProcessingRun, Appointment, Conversation, EvaluationRun, Lead, ScoringBreakdown, User
from app.scoring.engine import rule_version
from app.security.deps import get_current_user, require_admin
from app.services import audit
from app.services.app_config import get_config, reset_value, set_value
from app.services.pipeline import rescore_lead

router = APIRouter(prefix="/api/settings", tags=["settings"])
eval_router = APIRouter(prefix="/api/evaluation", tags=["evaluation"])


@router.get("")
def get_all(db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    cfg = get_config(db)
    s = get_settings()
    return {
        "notice": "All business settings are demonstration assumptions, not verified Lawn Buddies policies.",
        "model": {"active": cfg.model, "primary_default": s.ollama_model, "fallback": s.ollama_fallback_model,
                  "embedding": s.ollama_embed_model, "base_url": s.ollama_base_url,
                  "timeout_seconds": s.ollama_timeout_seconds, "max_retries": s.ollama_max_retries},
        "supported_services": cfg.supported_services,
        "unsupported_services": UNSUPPORTED_SERVICES,
        "default_supported_services": SUPPORTED_SERVICES,
        "service_area": cfg.service_area,
        "service_state": cfg.service_state,
        "inbound_weights": cfg.inbound_weights,
        "outbound_weights": cfg.outbound_weights,
        "thresholds": cfg.thresholds,
        "rule_versions": {"inbound": rule_version("inbound", cfg.inbound_weights, cfg.thresholds),
                          "outbound": rule_version("outbound", cfg.outbound_weights, cfg.thresholds)},
        "limits": {"max_upload_bytes": s.max_upload_bytes, "max_import_rows": s.max_import_rows,
                   "capture_rate_limit_per_minute": s.capture_rate_limit_per_minute},
    }


class ScoringIn(BaseModel):
    inbound_weights: dict[str, int]
    outbound_weights: dict[str, int]
    thresholds: dict[str, int]

    @field_validator("inbound_weights")
    @classmethod
    def _in(cls, v: dict[str, int]) -> dict[str, int]:
        return _check_weights(v, INBOUND_WEIGHTS)

    @field_validator("outbound_weights")
    @classmethod
    def _out(cls, v: dict[str, int]) -> dict[str, int]:
        return _check_weights(v, OUTBOUND_WEIGHTS)

    @field_validator("thresholds")
    @classmethod
    def _thr(cls, v: dict[str, int]) -> dict[str, int]:
        if set(v) != {"hot", "warm"} or not (0 < v["warm"] < v["hot"] <= 100):
            raise ValueError("thresholds need 0 < warm < hot <= 100")
        return v


def _check_weights(v: dict[str, int], template: dict[str, int]) -> dict[str, int]:
    if set(v) != set(template):
        raise ValueError(f"weights must have exactly these keys: {sorted(template)}")
    if any(x < 0 or x > 100 for x in v.values()):
        raise ValueError("each weight must be between 0 and 100")
    if sum(v.values()) != 100:
        raise ValueError(f"weights must sum to 100 (got {sum(v.values())})")
    return v


@router.put("/scoring")
def update_scoring(body: ScoringIn, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    set_value(db, "inbound_weights", body.inbound_weights)
    set_value(db, "outbound_weights", body.outbound_weights)
    set_value(db, "thresholds", body.thresholds)
    audit.log(db, "scoring_rules_updated", user_id=user.id, entity_type="settings")
    db.commit()
    return get_all(db, user)


@router.post("/scoring/reset")
def reset_scoring(db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    for k in ("inbound_weights", "outbound_weights", "thresholds"):
        reset_value(db, k)
    audit.log(db, "scoring_rules_reset", user_id=user.id, entity_type="settings")
    db.commit()
    return get_all(db, user)


class ServicesIn(BaseModel):
    supported_services: dict[str, str] = Field(min_length=1)


@router.put("/services")
def update_services(body: ServicesIn, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    from app.core.business import ALL_SERVICE_CATEGORIES

    bad = set(body.supported_services) - set(ALL_SERVICE_CATEGORIES)
    if bad:
        raise HTTPException(status_code=422, detail=f"Unknown service categories: {sorted(bad)}")
    set_value(db, "supported_services", body.supported_services)
    audit.log(db, "services_updated", user_id=user.id, entity_type="settings", count=len(body.supported_services))
    db.commit()
    return get_all(db, user)


class AreaIn(BaseModel):
    service_area: dict[str, list[str]] = Field(min_length=1)

    @field_validator("service_area")
    @classmethod
    def _zips(cls, v: dict[str, list[str]]) -> dict[str, list[str]]:
        for town, zips in v.items():
            if not town.strip() or any(not (z.isdigit() and len(z) == 5) for z in zips):
                raise ValueError(f"invalid town/ZIP entry: {town}")
        return v


@router.put("/service-area")
def update_area(body: AreaIn, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    set_value(db, "service_area", body.service_area)
    audit.log(db, "service_area_updated", user_id=user.id, entity_type="settings", towns=len(body.service_area))
    db.commit()
    return get_all(db, user)


class ModelIn(BaseModel):
    name: str = Field(min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9._:\-/]+$")


@router.put("/model")
def update_model(body: ModelIn, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    status = ollama_status()
    if status["reachable"] and not any(i == body.name or i == f"{body.name}:latest" for i in status["installed"]):
        raise HTTPException(status_code=422, detail=f"Model '{body.name}' is not installed. Run: ollama pull {body.name}")
    set_value(db, "model", {"name": body.name})
    audit.log(db, "model_changed", user_id=user.id, entity_type="settings", model=body.name)
    db.commit()
    return get_all(db, user)


@router.post("/rescore-all")
def rescore_all(db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    """Re-apply current deterministic rules to all processed inbound leads (no AI calls)."""
    leads = db.scalars(select(Lead).where(Lead.lead_type == "inbound", Lead.processing_status == "processed")).all()
    for lead in leads:
        rescore_lead(db, lead)
    audit.log(db, "leads_rescored", user_id=user.id, entity_type="lead", count=len(leads))
    db.commit()
    return {"rescored": len(leads)}


class ResetIn(BaseModel):
    confirm: str


@router.post("/reset-data")
def reset_data(body: ResetIn, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    """Delete all leads, conversations and AI run metadata. Users and settings are kept."""
    if body.confirm != "DELETE ALL LEADS":
        raise HTTPException(status_code=422, detail="Type DELETE ALL LEADS to confirm")
    counts = {"leads": db.query(Lead).count(), "conversations": db.query(Conversation).count()}
    db.execute(delete(ScoringBreakdown))
    db.execute(delete(AIProcessingRun))
    db.execute(delete(Appointment))
    db.execute(delete(Conversation))
    db.execute(delete(Lead))
    audit.log(db, "data_reset", user_id=user.id, entity_type="system", **counts)
    db.commit()
    return {"deleted": counts}


# ------------------------------------------------------------- evaluation
_eval_state: dict = {"running": False, "progress": None, "error": None, "last_run_id": None}


@eval_router.get("/runs")
def eval_runs(db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    runs = db.scalars(select(EvaluationRun).order_by(EvaluationRun.id.desc()).limit(50)).all()
    return {"items": [evaluation_out(r, include_cases=False) for r in runs], "state": _eval_state}


@eval_router.get("/runs/{run_id}")
def eval_run(run_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    r = db.get(EvaluationRun, run_id)
    if not r:
        raise HTTPException(status_code=404, detail="Evaluation run not found")
    return evaluation_out(r)


class EvalIn(BaseModel):
    limit: int | None = Field(None, ge=3, le=500)
    model: str | None = Field(None, max_length=80, pattern=r"^[a-zA-Z0-9._:\-/]+$")


@eval_router.post("/run", status_code=202)
def start_eval(body: EvalIn, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    if _eval_state["running"]:
        raise HTTPException(status_code=409, detail="An evaluation is already running")
    model = body.model or get_config(db).model
    _eval_state.update(running=True, progress={"done": 0, "total": None}, error=None)
    audit.log(db, "evaluation_started", user_id=user.id, entity_type="evaluation", model=model, limit=body.limit)
    db.commit()

    def work() -> None:
        from app.evaluation.runner import run_evaluation

        session = SessionLocal()
        try:
            def progress(done: int, total: int) -> None:
                _eval_state["progress"] = {"done": done, "total": total}

            run = run_evaluation(session, model=model, limit=body.limit, progress=progress)
            _eval_state["last_run_id"] = run.id
        except Exception as e:  # surface the failure honestly
            _eval_state["error"] = f"{e.__class__.__name__}: {str(e)[:200]}"
        finally:
            _eval_state["running"] = False
            session.close()

    threading.Thread(target=work, daemon=True, name="evaluation").start()
    return {"started": True, "model": model}

