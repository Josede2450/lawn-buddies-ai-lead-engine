"""Model -> JSON serializers for API responses."""
from __future__ import annotations

from datetime import UTC

from app.models import AIProcessingRun, AuditLog, Conversation, EvaluationRun, Lead, User
from app.scoring.actions import ACTION_LABELS


def iso(dt) -> str | None:
    """ISO-8601 with an explicit offset. SQLite drops tzinfo on read; stored values are always UTC."""
    if not dt:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.isoformat()


def user_out(u: User) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role}


def lead_summary(lead: Lead) -> dict:
    return {
        "id": lead.id, "lead_type": lead.lead_type, "source": lead.source,
        "display_name": lead.business_name or lead.customer_name or None,
        "customer_name": lead.customer_name, "business_name": lead.business_name,
        "requested_service": lead.requested_service, "service_category": lead.service_category,
        "city": lead.city, "state": lead.state, "zip_code": lead.zip_code,
        "classification": lead.classification, "qualification_status": lead.qualification_status,
        "purchase_intent": lead.purchase_intent,
        "lead_score": lead.lead_score, "priority": lead.priority, "pipeline_status": lead.pipeline_status,
        "processing_status": lead.processing_status, "recommended_action": lead.recommended_action,
        "recommended_action_label": ACTION_LABELS.get(lead.recommended_action or "", None),
        "duplicate_of_id": lead.duplicate_of_id, "injection_suspected": lead.injection_suspected,
        "is_synthetic": lead.is_synthetic, "created_at": iso(lead.created_at),
        "message_preview": (lead.original_message or "")[:140],
    }


def run_out(r: AIProcessingRun) -> dict:
    return {
        "id": r.id, "lead_id": r.lead_id, "conversation_id": r.conversation_id, "agent_name": r.agent_name,
        "model_name": r.model_name, "prompt_version": r.prompt_version, "status": r.status, "attempts": r.attempts,
        "duration_ms": r.duration_ms, "validation_result": r.validation_result,
        "validation_details": r.validation_details, "error": r.error, "created_at": iso(r.created_at),
    }


def lead_detail(lead: Lead) -> dict:
    d = lead_summary(lead)
    d.update({
        "original_message": lead.original_message,
        "raw_payload": lead.raw_payload,
        "customer_type": lead.customer_type, "email": lead.email, "phone": lead.phone, "address": lead.address,
        "property_type": lead.property_type, "property_count": lead.property_count, "budget": lead.budget,
        "frequency": lead.frequency, "requested_date": lead.requested_date, "urgency": lead.urgency,
        "purchase_intent": lead.purchase_intent,
        "classification_explanation": lead.classification_explanation,
        "evidence": lead.evidence or [], "missing_info": lead.missing_info or [],
        "additional_requirements": lead.additional_requirements or [],
        "qualification_reasons": lead.qualification_reasons or [], "scoring_profile": lead.scoring_profile,
        "service_area_status": lead.service_area_status,
        "recommended_action_reason": lead.recommended_action_reason,
        "followup_draft": lead.followup_draft, "followup_sources": lead.followup_sources or [],
        "ai_extraction": lead.ai_extraction, "ai_classification": lead.ai_classification,
        "ai_discovery": lead.ai_discovery, "grounding_corrections": lead.grounding_corrections or [],
        "processing_error": lead.processing_error, "manual_overrides": lead.manual_overrides or {},
        "field_sources": lead.field_sources or {}, "duplicate_reason": lead.duplicate_reason,
        "assigned_user": user_out(lead.assigned_user) if lead.assigned_user else None,
        "updated_at": iso(lead.updated_at),
        "scoring_breakdown": [
            {"criterion": b.criterion, "points_awarded": b.points_awarded, "max_points": b.max_points,
             "explanation": b.explanation, "rule_version": b.rule_version, "scoring_profile": b.scoring_profile}
            for b in lead.scoring_breakdown
        ],
        "processing_history": [run_out(r) for r in lead.runs],
    })
    return d


def conversation_out(c: Conversation, full: bool = False) -> dict:
    d = {"id": c.id, "session_ref": c.session_id[:8], "lead_id": c.lead_id, "status": c.status,
         "message_count": len(c.messages or []), "captured_fields": c.captured_fields or {},
         "created_at": iso(c.created_at), "updated_at": iso(c.updated_at), "is_synthetic": c.is_synthetic}
    if full:
        d["messages"] = c.messages or []
    return d


def audit_out(a: AuditLog) -> dict:
    return {"id": a.id, "user": a.user.email if a.user else None, "action": a.action, "entity_type": a.entity_type,
            "entity_id": a.entity_id, "timestamp": iso(a.timestamp), "metadata": a.safe_metadata or {}}


def evaluation_out(e: EvaluationRun, include_cases: bool = True) -> dict:
    d = {"id": e.id, "model_name": e.model_name, "prompt_version": e.prompt_version,
         "dataset_version": e.dataset_version, "case_count": e.case_count, "status": e.status,
         "duration_seconds": e.duration_seconds, "metrics": e.metrics, "created_at": iso(e.created_at)}
    if include_cases:
        d["failed_cases"] = e.failed_cases
    return d
