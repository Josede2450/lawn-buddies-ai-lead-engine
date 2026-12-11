"""AI processing monitor, knowledge base, conversations and activity logs."""
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.agents import classification, conversation, discovery, extraction, followup
from app.agents.llm import ollama_status
from app.api.serializers import audit_out, conversation_out, iso, run_out
from app.core.config import get_settings
from app.core.database import get_db
from app.models import AIProcessingRun, AuditLog, Conversation, KnowledgeChunk, KnowledgeDocument, User
from app.rag import store as rag
from app.security.deps import get_current_user, require_admin
from app.services import audit, worker
from app.services.app_config import get_config

router = APIRouter(prefix="/api", tags=["operations"])

AGENTS = [
    {"name": discovery.AGENT_NAME, "title": "Lead Discovery Agent", "prompt_version": discovery.PROMPT_VERSION,
     "role": "Assesses synthetic directory records for lawn-care suitability (not purchase intent)."},
    {"name": extraction.AGENT_NAME, "title": "Lead Extraction Agent", "prompt_version": extraction.PROMPT_VERSION,
     "role": "Turns unstructured messages into validated, grounded fields; null when not stated."},
    {"name": classification.AGENT_NAME, "title": "Lead Classification Agent", "prompt_version": classification.PROMPT_VERSION,
     "role": "Classifies intent semantically with a short, quoted explanation."},
    {"name": conversation.AGENT_NAME, "title": "Conversational Capture Agent", "prompt_version": conversation.PROMPT_VERSION,
     "role": "Chats with customers to collect missing details using retrieved company info."},
    {"name": followup.AGENT_NAME, "title": "Follow-up Recommendation Agent", "prompt_version": followup.PROMPT_VERSION,
     "role": "Writes a draft for the rule-chosen next action. Drafts are never sent."},
]


@router.get("/health", tags=["health"])
def health() -> dict:
    return {"status": "ok"}


@router.get("/ai/status")
def ai_status(db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    cfg = get_config(db)
    stats = db.execute(
        select(AIProcessingRun.agent_name, AIProcessingRun.status, func.count(AIProcessingRun.id),
               func.avg(AIProcessingRun.duration_ms), func.sum(AIProcessingRun.attempts))
        .group_by(AIProcessingRun.agent_name, AIProcessingRun.status)
    ).all()
    per_agent: dict[str, dict] = {a["name"]: {"success": 0, "failed": 0, "avg_ms_success": None, "retries": 0} for a in AGENTS}
    for name, status, n, avg_ms, attempts in stats:
        d = per_agent.setdefault(name, {"success": 0, "failed": 0, "avg_ms_success": None, "retries": 0})
        d[status] = n
        d["retries"] += int(attempts or 0) - n
        if status == "success":
            d["avg_ms_success"] = int(avg_ms or 0)
    return {
        "ollama": ollama_status(),
        "active_model": cfg.model,
        "agents": [{**a, **per_agent.get(a["name"], {})} for a in AGENTS],
        "queue": {"size": worker.queue_size(), "current_lead_id": worker.current_lead(),
                  "worker_enabled": get_settings().enable_worker},
    }


@router.get("/ai/runs")
def ai_runs(db: Session = Depends(get_db), _: User = Depends(get_current_user), agent: str | None = None,
            status: str | None = None, page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200)) -> dict:
    q = select(AIProcessingRun)
    cq = select(func.count(AIProcessingRun.id))
    if agent:
        q, cq = q.where(AIProcessingRun.agent_name == agent), cq.where(AIProcessingRun.agent_name == agent)
    if status:
        q, cq = q.where(AIProcessingRun.status == status), cq.where(AIProcessingRun.status == status)
    rows = db.scalars(q.order_by(AIProcessingRun.id.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    return {"items": [run_out(r) for r in rows], "total": db.scalar(cq), "page": page, "page_size": page_size}


# --------------------------------------------------------------- knowledge
@router.get("/knowledge/documents")
def kb_documents(db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    docs = db.scalars(select(KnowledgeDocument).order_by(KnowledgeDocument.doc_id)).all()
    embedded = db.scalar(select(func.count(KnowledgeChunk.id)).where(KnowledgeChunk.embedding.is_not(None))) or 0
    files_on_disk = sorted(p.stem for p in get_settings().knowledge_base_dir.glob("*.md"))
    return {
        "documents": [{"doc_id": d.doc_id, "title": d.title, "version": d.version[:12], "chunk_count": d.chunk_count,
                       "is_synthetic": d.is_synthetic, "updated_at": iso(d.updated_at)} for d in docs],
        "files_on_disk": files_on_disk, "embedded_chunks": embedded,
        "index_built": bool(docs),
    }


@router.get("/knowledge/documents/{doc_id}")
def kb_document(doc_id: str, db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    d = db.scalar(select(KnowledgeDocument).where(KnowledgeDocument.doc_id == doc_id))
    if d:
        path = get_settings().knowledge_base_dir / d.content_path
    else:
        path = get_settings().knowledge_base_dir / f"{doc_id}.md"
    # Only serve files from inside the knowledge base folder (no path traversal).
    base = get_settings().knowledge_base_dir.resolve()
    if not path.resolve().is_relative_to(base) or not path.exists():
        raise HTTPException(status_code=404, detail="Document not found")
    chunks = [{"index": c.chunk_index, "heading": c.heading, "chars": len(c.text), "embedded": c.embedding is not None}
              for c in (d.chunks if d else [])]
    return {"doc_id": doc_id, "title": d.title if d else doc_id, "content": path.read_text(encoding="utf-8"), "chunks": chunks}


@router.post("/knowledge/rebuild")
def kb_rebuild(db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    summary = rag.ingest(db)
    audit.log(db, "knowledge_index_rebuilt", user_id=user.id, entity_type="knowledge",
              documents=summary["documents"], chunks=summary["chunks"], embedded=summary["embedded_chunks"])
    db.commit()
    return summary


class SearchIn(BaseModel):
    query: str = Field(min_length=2, max_length=300)
    k: int = Field(4, ge=1, le=8)


@router.post("/knowledge/search")
def kb_search(body: SearchIn, db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    r = rag.search(db, body.query, k=body.k, min_score=0.0)
    return {"method": r.method, "note": r.note,
            "results": [{"doc_id": x.doc_id, "title": x.title, "heading": x.heading, "score": x.score, "text": x.text}
                        for x in r.results]}


# ----------------------------------------------------------- conversations
@router.get("/conversations")
def conversations(db: Session = Depends(get_db), _: User = Depends(get_current_user),
                  page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100)) -> dict:
    rows = db.scalars(select(Conversation).order_by(Conversation.id.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    return {"items": [conversation_out(c) for c in rows], "total": db.scalar(select(func.count(Conversation.id)))}


@router.get("/conversations/{conv_id}")
def conversation_detail(conv_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)) -> dict:
    c = db.get(Conversation, conv_id)
    if not c:
        raise HTTPException(status_code=404, detail="Conversation not found")
    runs = db.scalars(select(AIProcessingRun).where(AIProcessingRun.conversation_id == conv_id).order_by(AIProcessingRun.id)).all()
    return {**conversation_out(c, full=True), "runs": [run_out(r) for r in runs]}


# --------------------------------------------------------------- audit log
@router.get("/audit")
def audit_logs(db: Session = Depends(get_db), _: User = Depends(get_current_user), action: str | None = None,
               page: int = Query(1, ge=1), page_size: int = Query(50, ge=1, le=200)) -> dict:
    q, cq = select(AuditLog), select(func.count(AuditLog.id))
    if action:
        q, cq = q.where(AuditLog.action == action), cq.where(AuditLog.action == action)
    rows = db.scalars(q.order_by(AuditLog.id.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    actions = [a for (a,) in db.execute(select(AuditLog.action).distinct()).all()]
    return {"items": [audit_out(a) for a in rows], "total": db.scalar(cq), "actions": sorted(actions)}
