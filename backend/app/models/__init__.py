"""SQLAlchemy ORM models.

Design notes
- Validated AI outputs are stored on the lead (ai_* JSON columns) for provenance.
- AI processing runs store *metadata only* (agent, model, prompt version, timing,
  validation result): prompts/responses are not duplicated into logs.
- Audit logs carry "safe metadata" only (ids, field names, counts) — never message text.
"""
from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class User(TimestampMixin, Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default="reviewer")  # admin | reviewer
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Lead(TimestampMixin, Base):
    __tablename__ = "leads"
    __table_args__ = (
        Index("ix_leads_type_status", "lead_type", "qualification_status"),
        Index("ix_leads_priority", "priority"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    lead_type: Mapped[str] = mapped_column(String(20), index=True)  # inbound | outbound
    source: Mapped[str] = mapped_column(String(40), index=True)
    source_reference: Mapped[str | None] = mapped_column(String(80))

    # Customer / business information (as provided or extracted)
    customer_name: Mapped[str | None] = mapped_column(String(200))
    customer_type: Mapped[str | None] = mapped_column(String(60))
    business_name: Mapped[str | None] = mapped_column(String(200))
    email: Mapped[str | None] = mapped_column(String(254), index=True)
    phone: Mapped[str | None] = mapped_column(String(40), index=True)

    original_message: Mapped[str] = mapped_column(Text)
    raw_payload: Mapped[dict | None] = mapped_column(JSON)

    requested_service: Mapped[str | None] = mapped_column(String(200))
    service_category: Mapped[str | None] = mapped_column(String(60), index=True)
    address: Mapped[str | None] = mapped_column(String(250))
    city: Mapped[str | None] = mapped_column(String(120))
    state: Mapped[str | None] = mapped_column(String(40))
    zip_code: Mapped[str | None] = mapped_column(String(10))
    property_type: Mapped[str | None] = mapped_column(String(80))
    property_count: Mapped[int | None] = mapped_column(Integer)
    budget: Mapped[str | None] = mapped_column(String(120))
    frequency: Mapped[str | None] = mapped_column(String(40))
    requested_date: Mapped[str | None] = mapped_column(String(120))
    urgency: Mapped[str | None] = mapped_column(String(20))
    purchase_intent: Mapped[str | None] = mapped_column(String(40))

    classification: Mapped[str | None] = mapped_column(String(40), index=True)
    classification_explanation: Mapped[str | None] = mapped_column(Text)
    evidence: Mapped[list | None] = mapped_column(JSON)
    missing_info: Mapped[list | None] = mapped_column(JSON)
    additional_requirements: Mapped[list | None] = mapped_column(JSON)

    # Deterministic decisions
    qualification_status: Mapped[str] = mapped_column(String(30), default="pending", index=True)
    qualification_reasons: Mapped[list | None] = mapped_column(JSON)
    scoring_profile: Mapped[str | None] = mapped_column(String(20))
    lead_score: Mapped[int | None] = mapped_column(Integer)
    priority: Mapped[str | None] = mapped_column(String(10))
    service_area_status: Mapped[str | None] = mapped_column(String(20))  # in_area | out_of_area | unknown
    recommended_action: Mapped[str | None] = mapped_column(String(60))
    recommended_action_reason: Mapped[str | None] = mapped_column(Text)
    followup_draft: Mapped[str | None] = mapped_column(Text)
    followup_sources: Mapped[list | None] = mapped_column(JSON)

    # AI provenance (validated outputs)
    ai_extraction: Mapped[dict | None] = mapped_column(JSON)
    ai_classification: Mapped[dict | None] = mapped_column(JSON)
    ai_discovery: Mapped[dict | None] = mapped_column(JSON)
    grounding_corrections: Mapped[list | None] = mapped_column(JSON)
    injection_suspected: Mapped[bool] = mapped_column(Boolean, default=False)

    # Workflow
    processing_status: Mapped[str] = mapped_column(String(20), default="received", index=True)
    processing_error: Mapped[str | None] = mapped_column(Text)
    pipeline_status: Mapped[str] = mapped_column(String(20), default="new", index=True)
    manual_overrides: Mapped[dict | None] = mapped_column(JSON)
    # Provenance per field: customer_provided | chat_captured | ai_extracted | pattern_extracted |
    # manual_correction | directory_record
    field_sources: Mapped[dict | None] = mapped_column(JSON)
    duplicate_of_id: Mapped[int | None] = mapped_column(ForeignKey("leads.id", ondelete="SET NULL"))
    duplicate_reason: Mapped[str | None] = mapped_column(String(200))
    assigned_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True)

    scoring_breakdown: Mapped[list["ScoringBreakdown"]] = relationship(
        back_populates="lead", cascade="all, delete-orphan", order_by="ScoringBreakdown.id"
    )
    runs: Mapped[list["AIProcessingRun"]] = relationship(
        back_populates="lead", cascade="all, delete-orphan", order_by="AIProcessingRun.id"
    )
    assigned_user: Mapped[User | None] = relationship()


class Conversation(TimestampMixin, Base):
    __tablename__ = "conversations"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    lead_id: Mapped[int | None] = mapped_column(ForeignKey("leads.id", ondelete="SET NULL"))
    messages: Mapped[list] = mapped_column(JSON, default=list)
    captured_fields: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(20), default="active")  # active | complete | human_requested
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True)


class Appointment(TimestampMixin, Base):
    """A site visit booked by the assistant (services/scheduling.py). Demonstration only: nothing is
    sent to a calendar and no one is notified outside this app."""

    __tablename__ = "appointments"

    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int | None] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"), index=True)
    conversation_id: Mapped[int | None] = mapped_column(ForeignKey("conversations.id", ondelete="SET NULL"), index=True)
    starts_at: Mapped[str] = mapped_column(String(16), index=True)  # local business time, YYYY-MM-DDTHH:MM
    customer_name: Mapped[str] = mapped_column(String(120))
    contact: Mapped[str] = mapped_column(String(254))
    service: Mapped[str] = mapped_column(String(120))
    location: Mapped[str] = mapped_column(String(160))
    frequency: Mapped[str | None] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="booked", index=True)  # booked | completed | cancelled
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True)


class AIProcessingRun(Base):
    __tablename__ = "ai_processing_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int | None] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"), index=True)
    conversation_id: Mapped[int | None] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"))
    agent_name: Mapped[str] = mapped_column(String(40), index=True)
    model_name: Mapped[str] = mapped_column(String(80))
    prompt_version: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), index=True)  # success | failed
    attempts: Mapped[int] = mapped_column(Integer, default=1)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    validation_result: Mapped[str] = mapped_column(String(40))
    validation_details: Mapped[list | None] = mapped_column(JSON)
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)

    lead: Mapped[Lead | None] = relationship(back_populates="runs")


class ScoringBreakdown(Base):
    __tablename__ = "scoring_breakdowns"

    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"), index=True)
    scoring_profile: Mapped[str] = mapped_column(String(20))
    criterion: Mapped[str] = mapped_column(String(60))
    points_awarded: Mapped[int] = mapped_column(Integer)
    max_points: Mapped[int] = mapped_column(Integer)
    explanation: Mapped[str] = mapped_column(Text)
    rule_version: Mapped[str] = mapped_column(String(20))

    lead: Mapped[Lead] = relationship(back_populates="scoring_breakdown")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    action: Mapped[str] = mapped_column(String(60), index=True)
    entity_type: Mapped[str | None] = mapped_column(String(40))
    entity_id: Mapped[str | None] = mapped_column(String(40))
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    safe_metadata: Mapped[dict | None] = mapped_column(JSON)

    user: Mapped[User | None] = relationship()


class KnowledgeDocument(Base):
    __tablename__ = "knowledge_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    doc_id: Mapped[str] = mapped_column(String(80), unique=True)
    title: Mapped[str] = mapped_column(String(200))
    content_path: Mapped[str] = mapped_column(String(300))
    version: Mapped[str] = mapped_column(String(64))  # sha256 of content
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    chunks: Mapped[list["KnowledgeChunk"]] = relationship(cascade="all, delete-orphan", back_populates="document")


class KnowledgeChunk(Base):
    __tablename__ = "knowledge_chunks"
    __table_args__ = (UniqueConstraint("document_id", "chunk_index"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("knowledge_documents.id", ondelete="CASCADE"), index=True)
    chunk_index: Mapped[int] = mapped_column(Integer)
    heading: Mapped[str | None] = mapped_column(String(200))
    text: Mapped[str] = mapped_column(Text)
    embedding: Mapped[bytes | None] = mapped_column(LargeBinary)
    embed_model: Mapped[str | None] = mapped_column(String(80))

    document: Mapped[KnowledgeDocument] = relationship(back_populates="chunks")


class EvaluationRun(Base):
    __tablename__ = "evaluation_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    model_name: Mapped[str] = mapped_column(String(80))
    prompt_version: Mapped[str] = mapped_column(String(80))
    dataset_version: Mapped[str] = mapped_column(String(80))
    case_count: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="completed")
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0)
    metrics: Mapped[dict] = mapped_column(JSON)
    failed_cases: Mapped[list] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class AppSetting(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[dict | list] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
