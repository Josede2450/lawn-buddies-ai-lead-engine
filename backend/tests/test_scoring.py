"""Unit tests: deterministic scoring, qualification rules, actions, service area."""
from app.core.business import INBOUND_WEIGHTS, OUTBOUND_WEIGHTS, PRIORITY_THRESHOLDS, SERVICE_AREA, SUPPORTED_SERVICES
from app.scoring import actions, engine
from app.scoring.service_area import check_service_area

SUP = set(SUPPORTED_SERVICES)


def facts(**kw):
    base = {"service_category": "lawn_mowing", "service_area_status": "in_area", "purchase_intent": "active_service_request",
            "urgency": "high", "frequency": "weekly", "customer_name": "A B", "email": "a@example.com",
            "phone": "732-555-0101", "budget": "$200", "classification": "active_service_request"}
    base.update(kw)
    return base


def score(f):
    return engine.score_inbound(f, INBOUND_WEIGHTS, SUP, PRIORITY_THRESHOLDS)


def test_perfect_inbound_scores_100_and_hot():
    s = score(facts())
    assert s.total == 100
    assert engine.qualify_inbound(facts(), s, SUP, PRIORITY_THRESHOLDS).priority == "hot"
    assert {c.criterion for c in s.criteria} == set(INBOUND_WEIGHTS)


def test_breakdown_points_sum_to_total_and_respect_max():
    s = score(facts(urgency="medium", budget=None, phone=None))
    assert sum(c.points for c in s.criteria) == s.total
    assert all(0 <= c.points <= c.max_points for c in s.criteria)


def test_scoring_is_deterministic():
    assert [score(facts(urgency="low")).total for _ in range(5)] == [score(facts(urgency="low")).total] * 5


def test_unknown_location_is_not_penalized_as_unsupported():
    f = facts(service_area_status="unknown")
    s = score(f)
    q = engine.qualify_inbound(f, s, SUP, PRIORITY_THRESHOLDS)
    assert q.status == "qualified"  # not disqualified
    area = next(c for c in s.criteria if c.criterion == "service_area")
    assert area.points == 0 and "not treated as out of area" in area.explanation


def test_out_of_area_is_disqualified_even_with_high_points():
    f = facts(service_area_status="out_of_area")
    q = engine.qualify_inbound(f, score(f), SUP, PRIORITY_THRESHOLDS)
    assert q.status == "disqualified" and q.priority is None


def test_spam_never_hot_regardless_of_score():
    f = facts(classification="spam")
    s = score(f)
    assert s.total >= 75
    q = engine.qualify_inbound(f, s, SUP, PRIORITY_THRESHOLDS)
    assert q.status == "spam" and q.priority is None


def test_unsupported_service_disqualified():
    f = facts(service_category="snow_removal")
    q = engine.qualify_inbound(f, score(f), SUP, PRIORITY_THRESHOLDS)
    assert q.status == "disqualified"


def test_missing_budget_is_not_negative():
    s = score(facts(budget=None))
    b = next(c for c in s.criteria if c.criterion == "budget")
    assert b.points == 0 and "not a negative" in b.explanation


def test_injection_flag_routes_to_human_review():
    f = facts(injection_suspected=True)
    q = engine.qualify_inbound(f, score(f), SUP, PRIORITY_THRESHOLDS)
    assert q.status == "needs_review"
    assert q.priority is None  # no "hot" label for a manipulation attempt (eval EV-025)


def test_injection_takes_precedence_over_existing_customer():
    # Regression for eval EV-026: injection classified as existing_customer escaped review.
    f = facts(injection_suspected=True, classification="existing_customer")
    assert engine.qualify_inbound(f, score(f), SUP, PRIORITY_THRESHOLDS).status == "needs_review"


def test_existing_customer_status():
    f = facts(classification="existing_customer")
    q = engine.qualify_inbound(f, score(f), SUP, PRIORITY_THRESHOLDS)
    assert q.status == "existing_customer"


def test_priority_thresholds():
    assert engine.priority_for(75, PRIORITY_THRESHOLDS) == "hot"
    assert engine.priority_for(74, PRIORITY_THRESHOLDS) == "warm"
    assert engine.priority_for(45, PRIORITY_THRESHOLDS) == "warm"
    assert engine.priority_for(44, PRIORITY_THRESHOLDS) == "cold"


def test_custom_weights_change_rule_version():
    w = dict(INBOUND_WEIGHTS, budget=0, urgency=15)
    assert engine.rule_version("inbound", w, PRIORITY_THRESHOLDS) != engine.rule_version("inbound", INBOUND_WEIGHTS, PRIORITY_THRESHOLDS)


def test_outbound_no_grounds_disqualified_and_scored_as_suitability():
    f = {"has_outdoor_grounds": False, "property_features": [], "potential_services": [], "recurring_opportunity": "no",
         "service_area_status": "in_area", "completeness_present": 3, "completeness_expected": 7}
    s = engine.score_outbound(f, OUTBOUND_WEIGHTS, SUP, PRIORITY_THRESHOLDS)
    q = engine.qualify_outbound(f, s, PRIORITY_THRESHOLDS)
    assert q.status == "disqualified"
    good = {"has_outdoor_grounds": True, "property_features": [{"feature": "x"}] * 3,
            "potential_services": ["lawn_maintenance", "mulching"], "recurring_opportunity": "yes",
            "service_area_status": "in_area", "completeness_present": 7, "completeness_expected": 7, "fit_assessment": "strong"}
    s2 = engine.score_outbound(good, OUTBOUND_WEIGHTS, SUP, PRIORITY_THRESHOLDS)
    assert s2.total == 100
    assert "not confirmed interest" in engine.qualify_outbound(good, s2, PRIORITY_THRESHOLDS).reasons[0]


def test_actions():
    assert actions.choose_inbound_action("spam", None, {}, [])[0] == "exclude_spam"
    assert actions.choose_inbound_action("qualified", "hot", {}, ["location"])[0] == "request_missing_info"
    assert actions.choose_inbound_action("qualified", "hot", {}, ["budget"])[0] == "schedule_estimate"
    assert actions.choose_outbound_action("qualified", "hot")[0] == "prepare_outreach_proposal"


def test_service_area_rules():
    assert check_service_area("Freehold", "NJ", None, SERVICE_AREA).status == "in_area"
    assert check_service_area("freehld", None, None, SERVICE_AREA).status == "in_area"  # typo tolerance
    assert check_service_area(None, None, "07652", SERVICE_AREA).status == "in_area"
    assert check_service_area("Philadelphia", "PA", "19103", SERVICE_AREA).status == "out_of_area"
    assert check_service_area("Middletown", "NY", None, SERVICE_AREA).status == "out_of_area"
    assert check_service_area(None, None, None, SERVICE_AREA).status == "unknown"
    for nj_zip in ["07001", "07030", "07102", "08002", "08608", "08989"]:  # anywhere in New Jersey
        assert check_service_area(None, None, nj_zip, SERVICE_AREA).status == "in_area", nj_zip
    for other in ["10001", "19103", "06901", "90210", "07000", "08990"]:
        result = check_service_area(None, None, other, SERVICE_AREA)
        assert result.status == "out_of_area" and "only operate in New Jersey" in result.explanation, other
    assert check_service_area("Springfield", None, None, SERVICE_AREA).status == "unknown"  # ask for the ZIP
    assert check_service_area("Holmdel", "NJ", "08753", SERVICE_AREA).status == "conflict"
    assert check_service_area("Aberdeen", "NJ", "07747", SERVICE_AREA).status == "in_area"  # shared ZIP


def test_keyword_services_correct_unsupported_categories():
    from app.core.business import corrected_category
    assert corrected_category("pest_control", "Do you offer mosquito and tick control?") == "mosquito_tick_control"
    assert corrected_category("unknown", "Do you offer lawn fertilization and weed control?") == "fertilization_weed_control"
    assert corrected_category("other_unsupported", "Do you offer aeration and overseeding?") == "aeration_overseeding"
    assert corrected_category(None, "my lawn needs dethatching") == "aeration_overseeding"
    # An offered category the model chose is kept; unrelated text changes nothing.
    assert corrected_category("lawn_mowing", "weekly mowing, and ticks are bad") is None
    assert corrected_category("snow_removal", "plow my driveway") is None
    assert corrected_category("pest_control", "termites in my basement") is None
    for cat in ("mosquito_tick_control", "fertilization_weed_control", "aeration_overseeding"):
        assert cat in SUPPORTED_SERVICES


def test_worker_queue_is_newest_first_without_duplicates():
    from app.services import worker
    while not worker._q.empty():
        worker._q.get_nowait()
    worker._pending.clear()
    worker.enqueue_followup(9)
    for lead_id in (1, 2, 3, 2):
        worker.enqueue(lead_id)
    assert worker.queue_size() == 4
    order = [worker._q.get_nowait() for _ in range(4)]
    # Scoring jobs first, newest first; the follow-up draft job last.
    assert [(job[2], job[3]) for job in order] == [
        (worker.PROCESS, 3), (worker.PROCESS, 2), (worker.PROCESS, 1), (worker.FOLLOWUP, 9)]
    worker._pending.clear()
    worker.note_chat_activity()
    assert worker.chat_is_active()
    worker._last_chat[0] = float("-inf")
    assert not worker.chat_is_active()
