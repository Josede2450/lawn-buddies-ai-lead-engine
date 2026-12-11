"""Appointment scheduling — plain code, no AI.

The assistant only *talks* about timing. This module reads the day and time out of the
customer's own words, checks them against office hours and existing bookings, and
creates the appointment. Times are local business time, stored as "YYYY-MM-DDTHH:MM".
Hours mirror knowledge_base/hours_and_scheduling.md (a demonstration assumption).
"""
from __future__ import annotations

import re
from datetime import date, datetime, time, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Appointment

# weekday (Mon=0) -> first and last start hour of a one-hour visit. Sunday is closed.
VISIT_HOURS = {0: (8, 17), 1: (8, 17), 2: (8, 17), 3: (8, 17), 4: (8, 17), 5: (9, 12)}
MAX_DAYS_AHEAD = 90
HOURS_TEXT = "Monday to Friday 8 AM–6 PM and Saturday 9 AM–1 PM"

_WEEKDAYS = {"monday": 0, "mon": 0, "tuesday": 1, "tues": 1, "tue": 1, "wednesday": 2, "thursday": 3, "thurs": 3,
             "thu": 3, "friday": 4, "fri": 4, "saturday": 5, "sunday": 6}
_MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], start=1)}

_WEEKDAY_RE = re.compile(r"\b(" + "|".join(sorted(_WEEKDAYS, key=len, reverse=True)) + r")\b")
_MONTH_RE = re.compile(r"\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|"
                       r"sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.? (\d{1,2})(?:st|nd|rd|th)?\b")
_NUMERIC_RE = re.compile(r"(?<![\d/])(\d{1,2})/(\d{1,2})(?![\d/])")
_AMPM_RE = re.compile(r"(?<![\d:])(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?\s?m\.?(?![a-z])")
_CLOCK_RE = re.compile(r"(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])")
_AT_RE = re.compile(r"\bat (\d{1,2})(?:\s*o'?clock)?(?![\d:/])(?!\s*(?:am|pm|a\.m|p\.m|[a-z]*\s*(?:st|street|ave|road)))")
_ASKING_HOURS = re.compile(r"\b(are|is) (you|the office) open\b|\b(office|business|opening) hours\b|\bwhat time do you\b")


def parse_date(text: str, today: date) -> date | None:
    t = text.lower()
    if m := _MONTH_RE.search(t):
        return _upcoming(_MONTHS[m.group(1)[:3]], int(m.group(2)), today)
    if m := _NUMERIC_RE.search(t):
        return _upcoming(int(m.group(1)), int(m.group(2)), today)
    if re.search(r"\bday after tomorrow\b", t):
        return today + timedelta(days=2)
    if re.search(r"\btomorrow\b", t):
        return today + timedelta(days=1)
    if re.search(r"\btoday\b", t):
        return today
    if m := _WEEKDAY_RE.search(t):
        ahead = (_WEEKDAYS[m.group(1)] - today.weekday()) % 7 or 7  # always the next one, never today
        return today + timedelta(days=ahead)
    return None


def _upcoming(month: int, day: int, today: date) -> date | None:
    try:
        d = date(today.year, month, day)
        return d if d >= today else date(today.year + 1, month, day)
    except ValueError:
        return None


def parse_time(text: str) -> time | None:
    t = text.lower()
    if m := _AMPM_RE.search(t):
        h, mins = int(m.group(1)), int(m.group(2) or 0)
        if 1 <= h <= 12:
            return time(h % 12 + (12 if m.group(3) == "p" else 0), mins)
    if m := _CLOCK_RE.search(t):
        h = int(m.group(1))
        return time(h + 12 if 1 <= h <= 6 else h, int(m.group(2)))  # "2:30" means afternoon
    if m := _AT_RE.search(t):
        h = int(m.group(1))
        if 1 <= h <= 12:
            return time(h + 12 if h <= 6 else h, 0)
    if re.search(r"\bnoon\b|\bmidday\b", t):
        return time(12, 0)
    if re.search(r"\bmorning\b", t) and "good morning" not in t:
        return time(9, 0)
    if re.search(r"\bafternoon\b", t) and "good afternoon" not in t:
        return time(13, 0)
    return None


def parse_visit(text: str, today: date) -> tuple[date | None, time | None]:
    """Day and/or time found in one customer message. Questions about office hours are ignored."""
    if _ASKING_HOURS.search(text.lower()):
        return None, None
    return parse_date(text, today), parse_time(text)


def day_label(d: date) -> str:
    return f"{d:%A, %B} {d.day}"


def time_label(t: time) -> str:
    return f"{t.hour % 12 or 12}:{t.minute:02d} {'PM' if t.hour >= 12 else 'AM'}"


def when_label(starts_at: str) -> str:
    dt = datetime.fromisoformat(starts_at)
    return f"{day_label(dt.date())} at {time_label(dt.time())}"


def slot_key(d: date, t: time) -> str:
    return f"{d.isoformat()}T{t.hour:02d}:{t.minute:02d}"


def taken(db: Session, starts_at: str, ignore_id: int | None = None) -> bool:
    q = select(Appointment.id).where(Appointment.starts_at == starts_at, Appointment.status == "booked")
    if ignore_id:
        q = q.where(Appointment.id != ignore_id)
    return db.scalar(q) is not None


def day_problem(d: date, now: datetime) -> str | None:
    if d < now.date():
        return "That date has already passed."
    if d > now.date() + timedelta(days=MAX_DAYS_AHEAD):
        return f"We can only book up to {MAX_DAYS_AHEAD} days ahead."
    if d.weekday() not in VISIT_HOURS:
        return "We're closed on Sundays."
    return None


def slot_problem(db: Session, d: date, t: time, now: datetime, ignore_id: int | None = None) -> str | None:
    """Why this exact slot can't be booked, or None if it can."""
    if problem := day_problem(d, now):
        return problem
    first, last = VISIT_HOURS[d.weekday()]
    if not (time(first) <= t <= time(last)):
        return f"{time_label(t)} is outside our visit hours that day ({time_label(time(first))} to {time_label(time(last))} starts)."
    if datetime.combine(d, t) < now + timedelta(hours=2):
        return "That's too soon for us to get a crew out."
    if taken(db, slot_key(d, t), ignore_id):
        return f"{day_label(d)} at {time_label(t)} is already booked."
    return None


def suggest_slots(db: Session, now: datetime, on: date | None = None, count: int = 4) -> list[dict]:
    """Next free slots (mid-morning / afternoon), on one day if given and possible."""
    days = [on] if on and not day_problem(on, now) else []
    days += [now.date() + timedelta(days=i) for i in range(1, 15)]
    out: list[dict] = []
    seen: set[str] = set()
    for d in days:
        if day_problem(d, now):
            continue
        wanted = 0
        for hour in (10, 14, 9, 11, 13, 15) if d == on else (10, 14):
            t = time(hour)
            key = slot_key(d, t)
            if key in seen or slot_problem(db, d, t, now):
                continue
            seen.add(key)
            short = f"{d:%a, %b} {d.day} · {time_label(t)}"
            out.append({"label": short, "message": f"{day_label(d)} at {time_label(t)}"})
            wanted += 1
            if len(out) >= count:
                return out
            if wanted >= (count if d == on else 2):
                break
    return out
