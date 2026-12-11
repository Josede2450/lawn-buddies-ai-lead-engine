"""Deterministic next-action selection. The follow-up agent only writes the draft."""
from __future__ import annotations

# Actions for which an AI-written draft is useful.
DRAFTABLE = {
    "request_missing_info", "schedule_estimate", "confirm_service_availability", "nurture_follow_up",
    "schedule_future_follow_up", "decline_unsupported_service", "decline_out_of_area", "route_to_support",
    "prepare_outreach_proposal", "research_service_requirements",
}

ACTION_LABELS = {
    "exclude_spam": "Exclude as spam",
    "route_to_support": "Route to customer support",
    "decline_unsupported_service": "Politely decline (service not offered)",
    "decline_out_of_area": "Politely decline (outside service area)",
    "human_review": "Send to human review",
    "reprocess": "Reprocess with AI (processing failed)",
    "request_missing_info": "Request missing information",
    "schedule_estimate": "Schedule an estimate",
    "confirm_service_availability": "Confirm service availability",
    "nurture_follow_up": "Nurture / light follow-up",
    "schedule_future_follow_up": "Schedule a future follow-up",
    "prepare_outreach_proposal": "Prepare a preliminary outreach proposal",
    "research_service_requirements": "Research service requirements",
    "no_action": "No action (not a fit)",
}

CRITICAL_INBOUND = ("location", "service", "contact")


def missing_inbound(facts: dict) -> list[str]:
    missing = []
    if facts.get("service_category") in (None, "unknown"):
        missing.append("service")
    if not (facts.get("city") or facts.get("zip_code")):
        missing.append("location")
    if not (facts.get("email") or facts.get("phone")):
        missing.append("contact")
    if not facts.get("customer_name"):
        missing.append("name")
    if not facts.get("zip_code"):
        missing.append("zip_code")
    if not facts.get("frequency"):
        missing.append("frequency")
    if not facts.get("requested_date"):
        missing.append("start_date")
    if not facts.get("budget"):
        missing.append("budget")
    return missing


def choose_inbound_action(status: str, priority: str | None, facts: dict, missing: list[str]) -> tuple[str, str]:
    if status == "spam":
        return "exclude_spam", "Message classified as spam."
    if status == "existing_customer":
        return "route_to_support", "Existing customer request belongs with support."
    if status == "disqualified":
        if facts.get("service_area_status") == "out_of_area":
            return "decline_out_of_area", "Location is outside the service area."
        return "decline_unsupported_service", "Requested service is not offered."
    if status == "needs_review":
        return "human_review", "Flagged for review by qualification rules."
    if status == "processing_failed":
        return "reprocess", "AI processing failed; original message preserved."
    crit = [m for m in missing if m in CRITICAL_INBOUND]
    if crit:
        return "request_missing_info", f"Missing critical details: {', '.join(crit)}."
    if facts.get("purchase_intent") == "future_interest":
        return "schedule_future_follow_up", "Customer is interested in a future season."
    if priority == "hot":
        return "schedule_estimate", "High-scoring lead with the details needed for an estimate."
    if priority == "warm":
        return "confirm_service_availability", "Promising lead; confirm availability and details."
    return "nurture_follow_up", "Low score; keep in touch without pressure."


def choose_outbound_action(status: str, priority: str | None) -> tuple[str, str]:
    if status == "disqualified":
        return "no_action", "Not a fit under the discovery rules."
    if status == "needs_review":
        return "human_review", "Needs research before any outreach."
    if status == "processing_failed":
        return "reprocess", "AI processing failed; record preserved."
    if priority == "hot":
        return "prepare_outreach_proposal", "Strong suitability (no purchase intent confirmed)."
    return "research_service_requirements", "Possible fit; research before outreach."
