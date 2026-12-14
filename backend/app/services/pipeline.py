"""Lead processing orchestration (plain Python, no agent framework).

Flow for one lead:
  sanitize/flag injection -> AI agents (extraction + classification, or discovery)
  -> schema validation (in agent runner) -> grounding checks (code)
  -> merge with customer-provided + manual fields -> service-area check (code)
  -> duplicate detection (code) -> scoring + qualification (code)
  -> next action (code) -> RAG + follow-up draft (AI) -> persist + audit.

The agents never touch the database; only this service writes, inside a
transaction. If an AI step fails the original lead is preserved and marked
processing_failed — no result is fabricated.
"""
from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents import classification as classification_agent
from app.agents import discovery as discovery_agent
from app.agents import extraction as extraction_agent
from app.agents import followup as followup_agent
from app.agents.base import AgentResult
from app.agents.llm import LLMClient, get_llm
from app.core.business import corrected_category
from app.models import AIProcessingRun, Lead, ScoringBreakdown
from app.rag import store as rag
from app.scoring import actions, engine
from app.scoring.service_area import check_service_area
from app.security.sanitize import detect_prompt_injection
from app.services import audit, dedupe
from app.services.app_config import BusinessConfig, get_config
from app.services.grounding import fuzzy_contains, ground_fields, ground_quotes, pattern_contacts

log = logging.getLogger("lead_engine.pipeline")

INBOUND_FIELDS = [
    "customer_name", "customer_type", "email", "phone", "requested_service", "service_category", "city", "state",
    "zip_code", "property_type", "property_count", "budget", "frequency", "requested_date", "urgency",
    "purchase_intent",
]
CUSTOMER_FORM_FIELDS = ["customer_name", "email", "phone", "address", "city", "state", "zip_code",
                        "requested_service", "property_type", "budget", "frequency", "requested_date"]

CLASS_TO_INTENT = {
    "active_service_request": "active_service_request", "quote_request": "quote_request",
    "future_interest": "future_interest", "general_inquiry": "information_only", "spam": "no_intent",
}


def record_run(db: Session, result: AgentResult, lead_id: int | None = None,
               conversation_id: int | None = None, extra_details: list[str] | None = None) -> AIProcessingRun:
    run = AIProcessingRun(
        lead_id=lead_id, conversation_id=conversation_id, agent_name=result.agent_name, model_name=result.model,
        prompt_version=result.prompt_version, status=result.status, attempts=result.attempts,
        duration_ms=result.duration_ms, validation_result=result.validation_result,
        validation_details=(result.validation_details + (extra_details or [])) or None,
        error=result.error,
    )
    db.add(run)
    return run


def _apply_fields(lead: Lead, values: dict[str, Any], source: str, sources: dict[str, str], overwrite: bool) -> None:
    for k, v in values.items():
        if v in (None, "", []) or not hasattr(lead, k):
            continue
        if overwrite or getattr(lead, k) in (None, ""):
            setattr(lead, k, v)
            sources[k] = source


def _reset_ai_fields(lead: Lead) -> None:
    for k in INBOUND_FIELDS + ["address", "classification", "classification_explanation", "evidence", "missing_info",
                               "additional_requirements", "lead_score", "priority", "recommended_action",
                               "recommended_action_reason", "followup_draft", "followup_sources", "ai_extraction",
                               "ai_classification", "ai_discovery", "grounding_corrections", "qualification_reasons",
                               "service_area_status", "duplicate_of_id", "duplicate_reason", "processing_error"]:
        setattr(lead, k, None)


def _lead_summary(lead: Lead) -> str:
    facts = {k: getattr(lead, k) for k in ("customer_name", "business_name", "requested_service", "city", "state",
                                            "zip_code", "frequency", "requested_date", "property_type") if getattr(lead, k)}
    lines = [f"{k}: {v}" for k, v in facts.items()]
    return "\n".join(lines) + "\n\nOriginal message:\n" + lead.original_message[:1500]


def _followup(db: Session, lead: Lead, missing: list[str], llm: LLMClient) -> None:
    if lead.recommended_action not in actions.DRAFTABLE:
        return
    query = f"{actions.ACTION_LABELS.get(lead.recommended_action, '')} {lead.requested_service or ''} " \
            f"{lead.city or ''} service area policies communication guidelines"
    retrieval = rag.search(db, query, k=4)
    result = followup_agent.run(
        action=actions.ACTION_LABELS.get(lead.recommended_action, lead.recommended_action),
        action_reason=lead.recommended_action_reason or "",
        lead_summary=_lead_summary(lead),
        missing_fields=missing,
        context_block=rag.context_block(retrieval),
        llm=llm,
    )
    retrieved_ids = {r.doc_id for r in retrieval.results}
    details = [f"retrieval: {retrieval.method}, {len(retrieval.results)} chunk(s)"]
    if result.ok:
        used = [s for s in result.output.sources_used if s in retrieved_ids]
        if len(used) != len(result.output.sources_used):
            details.append("removed source ids that were not retrieved")
        lead.followup_draft = f"Subject: {result.output.subject}\n\n{result.output.draft}"
        lead.followup_sources = [
            {"doc_id": r.doc_id, "title": r.title, "heading": r.heading, "score": r.score}
            for r in retrieval.results if r.doc_id in (used or retrieved_ids)
        ]
    record_run(db, result, lead_id=lead.id, extra_details=details)


# ------------------------------------------------------------------ inbound
def process_inbound(db: Session, lead: Lead, cfg: BusinessConfig, llm: LLMClient, with_followup: bool = True) -> None:
    text = lead.original_message
    injection = detect_prompt_injection(text)
    lead.injection_suspected = bool(injection)

    ext = extraction_agent.run(text, llm=llm)
    record_run(db, ext, lead_id=lead.id)
    cls = classification_agent.run(text, llm=llm)
    record_run(db, cls, lead_id=lead.id)

    sources: dict[str, str] = {}
    form = (lead.raw_payload or {}).get("form") or {}
    # Chat "form" values were pulled out of the conversation by the AI (and grounded), not typed into a form.
    form_source = "chat_captured" if lead.source == "chat" else "customer_provided"
    _apply_fields(lead, {k: form.get(k) for k in CUSTOMER_FORM_FIELDS}, form_source, sources, overwrite=True)

    if not (ext.ok and cls.ok):
        failed = [r for r in (ext, cls) if not r.ok]
        lead.processing_status = "failed"
        lead.qualification_status = "processing_failed"
        lead.processing_error = "; ".join(f"{r.agent_name}: {r.error}" for r in failed)
        lead.recommended_action, lead.recommended_action_reason = actions.choose_inbound_action("processing_failed", None, {}, [])
        lead.field_sources = sources
        _apply_manual(lead, sources)
        return

    e, c = ext.output, cls.output
    lead.ai_extraction = e.model_dump()
    lead.ai_classification = c.model_dump()

    # Grounding: AI facts must appear in the customer's text.
    grounded, corrections = ground_fields(e.model_dump(), text)
    ev_quotes = [ev.quote for ev in e.evidence]
    kept_ev, removed_ev = ground_quotes(ev_quotes, text)
    kept_cls_q, removed_cls = ground_quotes(c.evidence_quotes, text)
    if removed_ev or removed_cls:
        corrections.append({"field": "evidence", "removed_value": f"{removed_ev + removed_cls} quote(s)",
                            "reason": "quote not found in source text"})
    lead.grounding_corrections = corrections or None

    ai_values = {k: grounded.get(k) for k in INBOUND_FIELDS}
    if ai_values.get("service_category") in (None, "unknown") and c.service_category != "unknown":
        ai_values["service_category"] = c.service_category
    keyword_fix = corrected_category(ai_values.get("service_category"), text)
    if keyword_fix:
        ai_values["service_category"] = keyword_fix
    ai_values["urgency"] = ai_values.get("urgency") or c.urgency
    ai_values["purchase_intent"] = ai_values.get("purchase_intent") or CLASS_TO_INTENT.get(c.classification)
    if ai_values.get("customer_type") == "unknown":
        ai_values["customer_type"] = None
    if ai_values.get("email"):
        ai_values["email"] = ai_values["email"].lower()
    _apply_fields(lead, ai_values, "ai_extracted", sources, overwrite=False)
    _apply_fields(lead, pattern_contacts(text), "pattern_extracted", sources, overwrite=False)

    lead.classification = c.classification
    if keyword_fix and c.classification == "unsupported_service":
        lead.classification = "active_service_request"
    lead.classification_explanation = c.explanation
    lead.additional_requirements = e.additional_requirements or None
    lead.evidence = (
        [{"field": ev.field, "quote": ev.quote, "source": "extraction"} for ev in e.evidence if ev.quote in kept_ev]
        + [{"field": "classification", "quote": q, "source": "classification"} for q in kept_cls_q]
    ) or None
    _apply_manual(lead, sources)
    lead.field_sources = sources

    _finalize_inbound(db, lead, cfg, c.confidence, e.is_existing_customer, llm if with_followup else None)


def _apply_manual(lead: Lead, sources: dict[str, str]) -> None:
    for k, v in (lead.manual_overrides or {}).items():
        if hasattr(lead, k):
            setattr(lead, k, v)
            sources[k] = "manual_correction"


def _finalize_inbound(db: Session, lead: Lead, cfg: BusinessConfig, confidence: str | None,
                      is_existing: bool, llm: LLMClient | None) -> None:
    area = check_service_area(lead.city, lead.state, lead.zip_code, cfg.service_area, cfg.service_state)
    lead.service_area_status = area.status

    dup, why = dedupe.find_duplicate(db, lead)
    lead.duplicate_of_id, lead.duplicate_reason = (dup.id, why) if dup else (None, None)

    facts = {k: getattr(lead, k) for k in INBOUND_FIELDS}
    facts.update(classification=lead.classification, service_area_status=area.status, is_existing_customer=is_existing,
                 injection_suspected=lead.injection_suspected, classification_confidence=confidence,
                 multi_turn=lead.source == "chat" and "\n" in (lead.original_message or ""))
    score = engine.score_inbound(facts, cfg.inbound_weights, cfg.supported_set, cfg.thresholds)
    qual = engine.qualify_inbound(facts, score, cfg.supported_set, cfg.thresholds)
    missing = actions.missing_inbound(facts)

    reasons = [area.explanation, *qual.reasons]
    if dup:
        reasons.append(f"Possible duplicate of lead #{dup.id} ({why}).")
    channel = (lead.raw_payload or {}).get("channel") or {}
    if channel.get("human_requested"):
        reasons.append("Customer asked in the chat to talk to a person.")
    if channel.get("appointment"):
        reasons.append(f"Visit booked in the chat for {channel['appointment']}.")
    _store_score(db, lead, score, qual, reasons)
    lead.missing_info = missing
    lead.recommended_action, lead.recommended_action_reason = actions.choose_inbound_action(
        qual.status, qual.priority, facts, missing)
    lead.processing_status = "processed"
    lead.processing_error = None
    if llm is not None:
        _followup(db, lead, missing, llm)


def _store_score(db: Session, lead: Lead, score: engine.ScoreResult, qual: engine.Qualification, reasons: list[str]) -> None:
    # ORM deletes wait for the commit. An immediate DELETE would open a SQLite write lock and hold it through the
    # follow-up LLM call, blocking every other writer (chat, bookings) until it timed out.
    for old in db.scalars(select(ScoringBreakdown).where(ScoringBreakdown.lead_id == lead.id)):
        db.delete(old)
    for cr in score.criteria:
        db.add(ScoringBreakdown(lead_id=lead.id, scoring_profile=score.profile, criterion=cr.criterion,
                                points_awarded=cr.points, max_points=cr.max_points, explanation=cr.explanation,
                                rule_version=score.rule_version))
    lead.scoring_profile = score.profile
    lead.lead_score = score.total
    lead.qualification_status = qual.status
    lead.priority = qual.priority
    lead.qualification_reasons = [r for r in reasons if r]


# ----------------------------------------------------------------- outbound
DIRECTORY_FIELDS = {"business_name": "business_name", "address": "address", "city": "city", "state": "state",
                    "zip_code": "zip_code", "phone": "phone", "email": "email", "contact_name": "customer_name"}
COMPLETENESS_KEYS = ["address", "city", "zip_code", "description", "property_size", "contact_name", "phone"]


def process_outbound(db: Session, lead: Lead, cfg: BusinessConfig, llm: LLMClient, with_followup: bool = True) -> None:
    record = (lead.raw_payload or {}).get("record") or {}
    text = discovery_agent.record_to_text(record)
    lead.injection_suspected = bool(detect_prompt_injection(text))

    sources: dict[str, str] = {}
    _apply_fields(lead, {dst: record.get(src) for src, dst in DIRECTORY_FIELDS.items()}, "directory_record", sources, True)
    lead.property_type = record.get("category")
    sources["property_type"] = "directory_record"

    res = discovery_agent.run(record, llm=llm)
    record_run(db, res, lead_id=lead.id)
    if not res.ok:
        lead.processing_status, lead.qualification_status = "failed", "processing_failed"
        lead.processing_error = f"{res.agent_name}: {res.error}"
        lead.recommended_action, lead.recommended_action_reason = actions.choose_outbound_action("processing_failed", None)
        lead.field_sources = sources
        return

    d = res.output
    lead.ai_discovery = d.model_dump()
    corrections = []
    features = [f.model_dump() for f in d.property_features if fuzzy_contains(text, f.evidence, 0.8)]
    if len(features) != len(d.property_features):
        corrections.append({"field": "property_features",
                            "removed_value": f"{len(d.property_features) - len(features)} feature(s)",
                            "reason": "evidence phrase not found in record"})
    intent = d.purchase_intent
    if intent == "expressed" and not (d.purchase_intent_evidence and fuzzy_contains(text, d.purchase_intent_evidence, 0.8)):
        intent = "unknown"
        corrections.append({"field": "purchase_intent", "removed_value": "expressed",
                            "reason": "no explicit request found in record; intent set to unknown"})
    lead.grounding_corrections = corrections or None
    lead.purchase_intent = intent
    sources["purchase_intent"] = "ai_extracted"
    services = [s for s in d.potential_services if s != "unknown"]
    lead.service_category = next((s for s in services if s in cfg.supported_services), services[0] if services else None)
    lead.requested_service = ", ".join(services) or None
    lead.classification = "commercial_opportunity" if d.fit_assessment in ("strong", "possible") else None
    lead.classification_explanation = d.opportunity_summary
    lead.evidence = [{"field": "property_feature", "quote": f["evidence"], "source": "discovery"} for f in features] or None
    _apply_manual(lead, sources)
    lead.field_sources = sources

    area = check_service_area(lead.city, lead.state, lead.zip_code, cfg.service_area, cfg.service_state)
    lead.service_area_status = area.status
    dup, why = dedupe.find_duplicate(db, lead)
    lead.duplicate_of_id, lead.duplicate_reason = (dup.id, why) if dup else (None, None)

    present = sum(1 for k in COMPLETENESS_KEYS if record.get(k))
    facts = {"property_features": features, "has_outdoor_grounds": d.has_outdoor_grounds, "potential_services": services,
             "recurring_opportunity": d.recurring_opportunity, "service_area_status": area.status,
             "completeness_present": present, "completeness_expected": len(COMPLETENESS_KEYS),
             "fit_assessment": d.fit_assessment, "injection_suspected": lead.injection_suspected}
    score = engine.score_outbound(facts, cfg.outbound_weights, cfg.supported_set, cfg.thresholds)
    qual = engine.qualify_outbound(facts, score, cfg.thresholds)
    reasons = [area.explanation, *qual.reasons, "Purchase intent: " + ("explicitly expressed in record" if intent == "expressed" else "unknown (suitability only)")]
    if dup:
        reasons.append(f"Possible duplicate of prospect #{dup.id} ({why}).")
    _store_score(db, lead, score, qual, reasons)
    lead.missing_info = d.missing_information or None
    lead.recommended_action, lead.recommended_action_reason = actions.choose_outbound_action(qual.status, qual.priority)
    lead.processing_status = "processed"
    lead.processing_error = None
    if with_followup:
        _followup(db, lead, d.missing_information, llm)


def needs_followup(lead: Lead | None) -> bool:
    return bool(lead and lead.processing_status == "processed" and not lead.followup_draft
                and lead.recommended_action in actions.DRAFTABLE)


def draft_followup(db: Session, lead_id: int, llm: LLMClient | None = None) -> None:
    """Write the follow-up draft for an already scored lead (the worker runs this after scoring, at lower priority)."""
    lead = db.get(Lead, lead_id)
    if not needs_followup(lead):
        return
    try:
        _followup(db, lead, list(lead.missing_info or []), llm or get_llm(get_config(db).model))
        db.commit()
    except Exception:  # a failed draft never changes the lead's score or status
        db.rollback()
        log.exception("Follow-up draft failed for lead %s", lead_id)


# --------------------------------------------------------------- entrypoint
def process_lead(db: Session, lead_id: int, llm: LLMClient | None = None, user_id: int | None = None,
                 with_followup: bool = True) -> Lead | None:
    lead = db.get(Lead, lead_id)
    if lead is None:
        return None
    cfg = get_config(db)
    llm = llm or get_llm(cfg.model)
    lead.processing_status = "processing"
    db.commit()

    _reset_ai_fields(lead)
    try:
        if lead.lead_type == "outbound":
            process_outbound(db, lead, cfg, llm, with_followup)
        else:
            process_inbound(db, lead, cfg, llm, with_followup)
        audit.log(db, "lead_processed", user_id=user_id, entity_type="lead", entity_id=lead.id,
                  status=lead.qualification_status, processing=lead.processing_status, score=lead.lead_score)
        db.commit()
    except Exception as exc:  # unexpected error: keep the lead, mark it, never fake a result
        db.rollback()
        log.exception("Processing crashed for lead %s", lead_id)
        lead = db.get(Lead, lead_id)
        lead.processing_status = "failed"
        lead.qualification_status = "processing_failed"
        lead.processing_error = f"Internal processing error ({exc.__class__.__name__})."
        lead.recommended_action, lead.recommended_action_reason = "reprocess", "Unexpected processing error."
        audit.log(db, "lead_processing_error", entity_type="lead", entity_id=lead_id, error=exc.__class__.__name__)
        db.commit()
    return lead


def rescore_lead(db: Session, lead: Lead) -> None:
    """Re-apply deterministic rules after a manual correction (no AI call)."""
    cfg = get_config(db)
    sources = dict(lead.field_sources or {})
    _apply_manual(lead, sources)
    lead.field_sources = sources
    if lead.lead_type == "inbound" and lead.processing_status == "processed":
        conf = (lead.ai_classification or {}).get("confidence")
        existing = (lead.ai_extraction or {}).get("is_existing_customer", False)
        _finalize_inbound(db, lead, cfg, conf, existing, llm=None)
