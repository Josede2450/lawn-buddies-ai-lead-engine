"""Appointment booking: day/time parsing, the chat flow and the staff API. The model is mocked."""
from datetime import date, datetime, time, timedelta

from app.models import Appointment, Lead
from app.services import scheduling

TODAY = date(2026, 12, 10)  # a Thursday


def test_parse_day_and_time_from_customer_words():
    p = lambda s: scheduling.parse_visit(s, TODAY)  # noqa: E731
    assert p("next Tuesday at 10am") == (date(2026, 12, 15), time(10))
    assert p("tomorrow at 2:30 pm") == (date(2026, 12, 11), time(14, 30))
    assert p("Dec 18 in the morning") == (date(2026, 12, 18), time(9))
    assert p("12/21 at 3") == (date(2026, 12, 21), time(15))
    assert p("Friday") == (date(2026, 12, 11), None)
    assert p("noon works") == (None, time(12))
    assert p("January 5") == (date(2027, 1, 5), None)


def test_parse_ignores_numbers_that_are_not_times():
    p = lambda s: scheduling.parse_visit(s, TODAY)  # noqa: E731
    assert p("Jose 7325550142") == (None, None)
    assert p("I'm at 12 Oak Street, 07701") == (None, None)
    assert p("Good morning, I need mowing") == (None, None)
    assert p("Are you open Saturday at 9am?") == (None, None)


def test_slot_rules(db):
    now = datetime(2026, 12, 10, 12, 0)
    assert "Sundays" in scheduling.slot_problem(db, date(2026, 12, 13), time(10), now)
    assert "outside" in scheduling.slot_problem(db, date(2026, 12, 15), time(20), now)
    assert "passed" in scheduling.slot_problem(db, date(2026, 12, 1), time(10), now)
    assert "too soon" in scheduling.slot_problem(db, date(2026, 12, 10), time(13), now)
    assert scheduling.slot_problem(db, date(2026, 12, 15), time(10), now) is None
    assert len(scheduling.suggest_slots(db, now)) == 4


def _next_weekday(offset: int = 0) -> str:
    d = date.today() + timedelta(days=2 + offset)
    while d.weekday() > 4:
        d += timedelta(days=1)
    return f"{d:%B} {d.day}"


def _say(client, sid, fake_llm, text, captured=None, reply="A team member will contact you."):
    fake_llm.responses["ChatTurnOutput"] = {"reply": reply, "captured": captured or {}}
    r = client.post(f"/api/public/chat/{sid}/message", json={"message": text})
    assert r.status_code == 200, r.text
    return r.json()


def _ready_to_book(client, fake_llm, name="Jose", phone="732-555-0142"):
    sid = client.post("/api/public/chat/start").json()["session_id"]
    _say(client, sid, fake_llm, "I need lawn mowing in Red Bank 07701",
         {"requested_service": "lawn mowing", "service_category": "lawn_mowing", "city": "Red Bank", "zip_code": "07701"})
    out = _say(client, sid, fake_llm, f"{name} {phone}", {"customer_name": name})
    return sid, out


def test_assistant_asks_for_timing_once_it_has_the_details(client, fake_llm, db):
    _, out = _ready_to_book(client, fake_llm)
    # Code replaces "a team member will contact you" with the timing question and offers free slots.
    assert "What day and time" in out["reply"]["content"]
    assert "team member" not in out["reply"]["content"]
    assert len(out["reply"]["slots"]) == 4
    assert out["appointment"] is None and db.query(Appointment).count() == 0


def test_day_and_time_books_the_appointment(admin_client, fake_llm, db):
    sid, _ = _ready_to_book(admin_client, fake_llm)
    out = _say(admin_client, sid, fake_llm, f"{_next_weekday()} at 10am")
    assert out["reply"]["kind"] == "booking_confirmation"
    appt = out["appointment"]
    assert appt["name"] == "Jose" and appt["service"] == "Lawn mowing" and "10:00 AM" in appt["when"]
    lead = db.query(Lead).one()
    assert lead.pipeline_status == "estimate_scheduled"
    items = admin_client.get("/api/appointments").json()
    assert items["upcoming"] == 1 and items["items"][0]["lead_id"] == lead.id
    assert admin_client.get(f"/api/public/chat/{sid}").json()["appointment"]["reference"] == appt["reference"]
    # A follow-up question does not create a second booking.
    _say(admin_client, sid, fake_llm, "thanks!")
    assert db.query(Appointment).count() == 1


def test_day_then_time_in_separate_messages(client, fake_llm, db):
    sid, _ = _ready_to_book(client, fake_llm)
    day = _next_weekday()
    out = _say(client, sid, fake_llm, day)
    assert "What time" in out["reply"]["content"] and out["appointment"] is None
    assert _say(client, sid, fake_llm, "2pm")["appointment"]["when"].endswith("2:00 PM")


def test_taken_slot_is_not_double_booked_and_reschedule_works(client, fake_llm, db):
    day = _next_weekday()
    first, _ = _ready_to_book(client, fake_llm)
    _say(client, first, fake_llm, f"{day} at 10am")
    second, _ = _ready_to_book(client, fake_llm, name="Avery", phone="732-555-0143")
    out = _say(client, second, fake_llm, f"{day} at 10am")
    assert out["appointment"] is None and "already booked" in out["reply"]["content"] and out["reply"]["slots"]
    assert _say(client, second, fake_llm, "11am")["appointment"]["when"].endswith("11:00 AM")
    moved = _say(client, second, fake_llm, "Actually can we do 3pm instead?")
    assert moved["reply"]["kind"] == "booking_confirmation" and moved["appointment"]["when"].endswith("3:00 PM")
    assert db.query(Appointment).count() == 2


def test_out_of_area_is_never_booked(client, fake_llm, db):
    sid = client.post("/api/public/chat/start").json()["session_id"]
    out = _say(client, sid, fake_llm, f"Jose 732-555-0142, mowing in Boston MA {_next_weekday()} at 10am",
               {"requested_service": "mowing", "city": "Boston", "state": "MA", "customer_name": "Jose"})
    assert out["appointment"] is None and db.query(Appointment).count() == 0


def test_session_reports_signed_in_user_without_erroring_when_signed_out(client):
    r = client.get("/api/auth/session")
    assert r.status_code == 200 and r.json() == {"user": None}
    from tests.conftest import ADMIN_PW, _login
    assert _login(client, "admin@example.com", ADMIN_PW).get("/api/auth/session").json()["user"]["email"] == "admin@example.com"


def test_appointments_require_staff_login_and_status_updates(client, fake_llm, db):
    sid, _ = _ready_to_book(client, fake_llm)
    _say(client, sid, fake_llm, f"{_next_weekday()} at 10am")
    assert client.get("/api/appointments").status_code == 401
    from tests.conftest import ADMIN_PW, _login
    staff = _login(client, "admin@example.com", ADMIN_PW)
    aid = staff.get("/api/appointments").json()["items"][0]["id"]
    assert staff.patch(f"/api/appointments/{aid}", json={"status": "cancelled"}).json()["status"] == "cancelled"
    assert staff.get(f"/api/public/chat/{sid}").json()["appointment"] is None
    assert staff.get("/api/appointments").json()["upcoming"] == 0


def test_my_appointments_only_returns_this_browsers_upcoming_visits(client, fake_llm, db):
    sid, _ = _ready_to_book(client, fake_llm)
    booked = _say(client, sid, fake_llm, f"{_next_weekday()} at 10am")["appointment"]
    mine = client.post("/api/public/appointments", json={"session_ids": [sid]}).json()["items"]
    assert [a["reference"] for a in mine] == [booked["reference"]] and mine[0]["session_id"] == sid
    assert client.post("/api/public/appointments", json={"session_ids": ["not-my-chat"]}).json() == {"items": []}
    db.query(Appointment).one().status = "cancelled"
    db.commit()
    assert client.post("/api/public/appointments", json={"session_ids": [sid]}).json() == {"items": []}


def test_public_services_lists_what_is_offered(client):
    services = client.get("/api/public/services").json()["services"]
    assert "Lawn mowing" in services and not any("Pest" in s for s in services)


def test_ai_cannot_claim_a_booking_that_does_not_exist():
    from app.services.chat import _CLAIMS_BOOKED

    for claim in ["Perfect, Jose. I've booked your one-time lawn mowing service for December 12th at 12 PM.",
                  "You're all booked!", "Your visit is scheduled for Saturday.", "I have scheduled your visit."]:
        assert _CLAIMS_BOOKED.search(claim), claim
    for fine in ["What day and time would you like to book?", "Would you like to get a visit scheduled?",
                 "Once I have your ZIP code I can book it."]:
        assert not _CLAIMS_BOOKED.search(fine), fine


def test_missing_zip_says_not_booked_and_what_is_needed(db):
    from app.services.app_config import get_config
    from app.services.chat import not_booked_message

    captured = {"requested_service": "lawn mowing", "service_category": "lawn_mowing",
                "customer_name": "Jordan Lee", "phone": "732-555-0142"}
    assert not_booked_message(captured, get_config(db)) == "Your visit isn't booked yet. I still need your town or 5-digit ZIP code."
