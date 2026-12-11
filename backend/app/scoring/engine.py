"""Deterministic, explainable lead scoring and qualification.

The LLM never produces the number. It supplies validated *facts* (category,
intent, urgency...), and these pure functions turn facts into points using
configurable weights. Same input + same weights => same score, every time.

These are proposed demonstration business rules, not verified Lawn Buddies policy.
"""
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field

from app.core.business import RECURRING_FREQUENCIES


@dataclass
class Criterion:
    criterion: str
    points: int
    max_points: int
    explanation: str


@dataclass
class ScoreResult:
    profile: str
    total: int
    criteria: list[Criterion]
    rule_version: str


@dataclass
class Qualification:
    status: str
    priority: str | None
    reasons: list[str] = field(default_factory=list)


def rule_version(profile: str, weights: dict[str, int], thresholds: dict[str, int]) -> str:
    digest = hashlib.sha256(json.dumps([weights, thresholds], sort_keys=True).encode()).hexdigest()[:8]
    return f"{profile}-v1-{digest}"


def _scaled(weight: int, fraction: float) -> int:
    return int(round(weight * max(0.0, min(1.0, fraction))))


# ---------------------------------------------------------------- inbound
INTENT_FRACTION = {
    "active_service_request": 1.0,
    "quote_request": 1.0,
    "future_interest": 0.4,
    "information_only": 0.2,
    "no_intent": 0.0,
}
URGENCY_FRACTION = {"high": 1.0, "medium": 0.6, "low": 0.2}


def score_inbound(facts: dict, weights: dict[str, int], supported: set[str], thresholds: dict[str, int]) -> ScoreResult:
    w = weights
    c: list[Criterion] = []

    cat = facts.get("service_category")
    if cat in supported:
        c.append(Criterion("supported_service", w["supported_service"], w["supported_service"], f"'{cat}' is an offered service."))
    elif cat in (None, "unknown"):
        c.append(Criterion("supported_service", 0, w["supported_service"], "Service not specified yet (unknown, not a negative)."))
    else:
        c.append(Criterion("supported_service", 0, w["supported_service"], f"'{cat}' is not an offered service."))

    area = facts.get("service_area_status")
    area_msg = {
        "in_area": "Location verified inside the service area.",
        "out_of_area": "Location is outside the service area.",
        "conflict": "Location details conflict; needs confirmation (no points until verified).",
        "unknown": "Location not provided yet (unknown, not treated as out of area).",
    }.get(area or "unknown", "Location unknown.")
    c.append(Criterion("service_area", w["service_area"] if area == "in_area" else 0, w["service_area"], area_msg))

    intent = facts.get("purchase_intent")
    frac = INTENT_FRACTION.get(intent or "", 0.0)
    c.append(Criterion("purchase_intent", _scaled(w["purchase_intent"], frac), w["purchase_intent"],
                       f"Purchase intent: {intent or 'not determined'}."))

    urg = facts.get("urgency")
    c.append(Criterion("urgency", _scaled(w["urgency"], URGENCY_FRACTION.get(urg or "", 0.0)), w["urgency"],
                       f"Urgency: {urg or 'not stated'}."))

    freq = facts.get("frequency")
    rec = freq in RECURRING_FREQUENCIES
    c.append(Criterion("recurring_service", w["recurring_service"] if rec else 0, w["recurring_service"],
                       f"Frequency '{freq}' is recurring." if rec else f"Frequency: {freq or 'not stated'} (not recurring)."))

    parts = {"name": bool(facts.get("customer_name")), "email": bool(facts.get("email")), "phone": bool(facts.get("phone"))}
    frac = 0.2 * parts["name"] + 0.4 * parts["email"] + 0.4 * parts["phone"]
    have = [k for k, v in parts.items() if v] or ["none"]
    c.append(Criterion("contact_completeness", _scaled(w["contact_completeness"], frac), w["contact_completeness"],
                       f"Contact details present: {', '.join(have)}."))

    has_budget = bool(facts.get("budget"))
    c.append(Criterion("budget", w["budget"] if has_budget else 0, w["budget"],
                       "Budget stated by customer." if has_budget else "No budget stated (not a negative)."))

    total = min(100, sum(x.points for x in c))
    return ScoreResult("inbound", total, c, rule_version("inbound", w, thresholds))


def priority_for(score: int, thresholds: dict[str, int]) -> str:
    if score >= thresholds["hot"]:
        return "hot"
    if score >= thresholds["warm"]:
        return "warm"
    return "cold"


def qualify_inbound(facts: dict, score: ScoreResult, supported: set[str], thresholds: dict[str, int]) -> Qualification:
    cls = facts.get("classification")
    cat = facts.get("service_category")
    area = facts.get("service_area_status")
    reasons: list[str] = []

    if cls == "spam":
        return Qualification("spam", None, ["Classified as spam — excluded regardless of score."])
    if facts.get("injection_suspected"):
        # Checked before every other route: a manipulation attempt must not be able to
        # land in existing_customer/qualified, and it gets no priority until a person reviews it.
        return Qualification("needs_review", None, [
            "Message contains text that looks like instructions to the AI system (possible prompt injection); "
            "held for human review with no priority."])
    if cls == "existing_customer" or facts.get("is_existing_customer"):
        return Qualification("existing_customer", None, ["Existing customer — route to support, not sales."])
    if cls == "unsupported_service" and facts.get("multi_turn") and cat in supported:
        # A chat can *ask* about something we don't offer and then request something we do. When the
        # classifier and the extractor disagree like this, don't auto-decline: let a person look.
        if area == "out_of_area":
            return Qualification("disqualified", None, ["Location is outside the service area."])
        return Qualification("needs_review", priority_for(score.total, thresholds), [
            f"Conversation mentions a service we don't offer, but also requests '{cat}', which we do."])
    if cls == "unsupported_service" or (cat not in (None, "unknown") and cat not in supported):
        named = f"'{cat}' " if cat not in (None, "unknown") and cat not in supported else ""
        return Qualification("disqualified", None, [f"Requested service {named}is not offered."])
    if area == "out_of_area":
        return Qualification("disqualified", None, ["Location is outside the service area."])

    if cls in ("ambiguous", "human_review_required"):
        reasons.append(f"AI classification '{cls}' requires a person to review.")
    if area == "conflict":
        reasons.append("Location details conflict.")
    if facts.get("classification_confidence") == "low":
        reasons.append("AI classification confidence is low.")
    if reasons:
        return Qualification("needs_review", priority_for(score.total, thresholds), reasons)

    return Qualification("qualified", priority_for(score.total, thresholds), [f"Score {score.total} -> {priority_for(score.total, thresholds)}."])


# --------------------------------------------------------------- outbound
def score_outbound(facts: dict, weights: dict[str, int], supported: set[str], thresholds: dict[str, int]) -> ScoreResult:
    """Business *suitability* — explicitly not purchase intent."""
    w = weights
    c: list[Criterion] = []

    features = facts.get("property_features") or []
    grounds = facts.get("has_outdoor_grounds")
    if grounds is False:
        c.append(Criterion("property_characteristics", 0, w["property_characteristics"], "Record indicates no outdoor grounds."))
    else:
        frac = min(1.0, len(features) / 3) if features else (0.2 if grounds else 0.0)
        names = ", ".join(f["feature"] for f in features[:4]) or "none verified"
        c.append(Criterion("property_characteristics", _scaled(w["property_characteristics"], frac), w["property_characteristics"],
                           f"{len(features)} verified outdoor feature(s): {names}."))

    services = [s for s in (facts.get("potential_services") or []) if s in supported]
    frac = min(1.0, len(services) / 2)
    c.append(Criterion("service_match", _scaled(w["service_match"], frac), w["service_match"],
                       f"Offered services that fit: {', '.join(services) or 'none'}."))

    rec = facts.get("recurring_opportunity")
    frac = {"yes": 1.0, "unknown": 0.3, "no": 0.0}.get(rec or "unknown", 0.0)
    c.append(Criterion("recurring_potential", _scaled(w["recurring_potential"], frac), w["recurring_potential"],
                       f"Recurring opportunity: {rec or 'unknown'}."))

    area = facts.get("service_area_status")
    c.append(Criterion("service_area", w["service_area"] if area == "in_area" else 0, w["service_area"],
                       {"in_area": "Address verified inside the service area.", "out_of_area": "Address outside the service area.",
                        "conflict": "Address details conflict."}.get(area or "", "Location unknown.")))

    present = facts.get("completeness_present", 0)
    expected = max(1, facts.get("completeness_expected", 1))
    c.append(Criterion("information_completeness", _scaled(w["information_completeness"], present / expected),
                       w["information_completeness"], f"{present}/{expected} key directory fields present."))

    total = min(100, sum(x.points for x in c))
    return ScoreResult("outbound", total, c, rule_version("outbound", w, thresholds))


def qualify_outbound(facts: dict, score: ScoreResult, thresholds: dict[str, int]) -> Qualification:
    area = facts.get("service_area_status")
    if facts.get("has_outdoor_grounds") is False and not facts.get("property_features"):
        return Qualification("disqualified", None, ["No physical grounds to maintain — not a fit."])
    if area == "out_of_area":
        return Qualification("disqualified", None, ["Outside the service area."])
    reasons = []
    if facts.get("fit_assessment") == "unclear" or facts.get("has_outdoor_grounds") is None:
        reasons.append("Record lacks enough detail to judge grounds; research needed.")
    if area == "conflict":
        reasons.append("Address details conflict.")
    if facts.get("injection_suspected"):
        reasons.append("Record contains text that looks like instructions to the AI system.")
    if reasons:
        return Qualification("needs_review", priority_for(score.total, thresholds), reasons)
    return Qualification("qualified", priority_for(score.total, thresholds),
                         [f"Suitability {score.total} -> {priority_for(score.total, thresholds)} (not confirmed interest)."])
