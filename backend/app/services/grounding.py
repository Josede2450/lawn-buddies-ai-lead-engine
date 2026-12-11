"""Deterministic grounding checks: plain code verifying that AI-extracted facts
actually appear in the source text. Values that cannot be found are removed
(set to null) and recorded as corrections. This is the main guard against
hallucinated contact details, budgets and locations.
"""
from __future__ import annotations

import re
import unicodedata
from difflib import SequenceMatcher

STATE_NAMES = {
    "AL": "alabama", "AK": "alaska", "AZ": "arizona", "AR": "arkansas", "CA": "california", "CO": "colorado",
    "CT": "connecticut", "DE": "delaware", "FL": "florida", "GA": "georgia", "HI": "hawaii", "ID": "idaho",
    "IL": "illinois", "IN": "indiana", "IA": "iowa", "KS": "kansas", "KY": "kentucky", "LA": "louisiana",
    "ME": "maine", "MD": "maryland", "MA": "massachusetts", "MI": "michigan", "MN": "minnesota",
    "MS": "mississippi", "MO": "missouri", "MT": "montana", "NE": "nebraska", "NV": "nevada",
    "NH": "new hampshire", "NJ": "new jersey", "NM": "new mexico", "NY": "new york", "NC": "north carolina",
    "ND": "north dakota", "OH": "ohio", "OK": "oklahoma", "OR": "oregon", "PA": "pennsylvania",
    "RI": "rhode island", "SC": "south carolina", "SD": "south dakota", "TN": "tennessee", "TX": "texas",
    "UT": "utah", "VT": "vermont", "VA": "virginia", "WA": "washington", "WV": "west virginia",
    "WI": "wisconsin", "WY": "wyoming", "DC": "district of columbia",
}
_NAME_TO_ABBR = {v: k for k, v in STATE_NAMES.items()}
_EXTRA_STATE_ALIASES = {"nueva jersey": "NJ", "jersey": "NJ", "nueva york": "NY", "pensilvania": "PA"}

NUMBER_WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16,
    "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50,
    "a couple": 2, "a few": 3, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "diez": 10,
}


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9@.+\- ]", " ", s.lower())).strip()


def _digits(s: str) -> str:
    return re.sub(r"\D", "", s)


def fuzzy_contains(haystack: str, needle: str, threshold: float = 0.84) -> bool:
    """True if `needle` appears in `haystack`, tolerating small typos."""
    h, n = _norm(haystack), _norm(needle)
    if not n:
        return False
    if n in h:
        return True
    n_tokens = n.split()
    h_tokens = h.split()
    width = len(n_tokens)
    for i in range(len(h_tokens) - width + 1):
        window = " ".join(h_tokens[i : i + width])
        if SequenceMatcher(None, window, n).ratio() >= threshold:
            return True
    return False


def normalize_state(value: str | None) -> str | None:
    if not value:
        return None
    v = value.strip()
    if v.upper() in STATE_NAMES:
        return v.upper()
    low = _norm(v)
    return _NAME_TO_ABBR.get(low) or _EXTRA_STATE_ALIASES.get(low)


def state_in_text(text: str, abbr: str) -> bool:
    if re.search(rf"\b{abbr}\b", text):  # case-sensitive abbreviation (avoid "in", "me", "or")
        return True
    if re.search(rf"\b{abbr[0]}\.\s?{abbr[1]}\.", text, re.I):
        return True
    name = STATE_NAMES.get(abbr, "")
    low = _norm(text)
    if name and name in low:
        return True
    return any(alias in low and code == abbr for alias, code in _EXTRA_STATE_ALIASES.items())


def number_in_text(text: str, n: int) -> bool:
    if re.search(rf"(?<!\d){n}(?!\d)", text):
        return True
    low = text.lower()
    return any(word in low and val == n for word, val in NUMBER_WORDS.items() if re.search(rf"\b{word}\b", low))


EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")


def ground_fields(fields: dict, text: str) -> tuple[dict, list[dict]]:
    """Return (grounded_fields, corrections). Only checks fact-like fields."""
    out = dict(fields)
    corrections: list[dict] = []
    text_digits = _digits(text)
    low_text = text.lower()

    def drop(field: str, reason: str) -> None:
        corrections.append({"field": field, "removed_value": str(out.get(field))[:120], "reason": reason})
        out[field] = None

    email = out.get("email")
    if email:
        if not EMAIL_RE.match(email):
            drop("email", "not a valid email format")
        elif email.lower() not in low_text:
            drop("email", "email not found in source text")

    phone = out.get("phone")
    if phone:
        d = _digits(phone)
        if len(d) < 7:
            drop("phone", "too few digits for a phone number")
        elif d[-10:] not in text_digits and d not in text_digits:
            drop("phone", "phone digits not found in source text")

    zip_code = out.get("zip_code")
    if zip_code:
        z = _digits(zip_code)[:5]
        if len(z) != 5 or not re.search(rf"(?<!\d){z}(?!\d)", text):
            drop("zip_code", "ZIP code not found in source text")
        else:
            out["zip_code"] = z

    budget = out.get("budget")
    if budget:
        nums = re.findall(r"\d+", budget.replace(",", ""))
        if not nums:
            # A budget is an amount or range. Words like "cheaper" are not a budget (eval case EV-035).
            drop("budget", "budget has no stated amount")
        elif not all(re.search(rf"(?<!\d){num}(?!\d)", text.replace(",", "")) for num in nums):
            drop("budget", "budget amount not found in source text")

    name = out.get("customer_name")
    if name:
        tokens = [t for t in _norm(name).split() if len(t) > 1]
        if not tokens or not all(fuzzy_contains(text, t, 0.85) for t in tokens):
            drop("customer_name", "name not found in source text")

    city = out.get("city")
    if city and not re.search(r"[A-Za-z]", city):
        # Found in evaluation run #4 (qwen2.5:3b, EV-037): a ZIP code was returned as the city.
        drop("city", "city has no letters (looks like a ZIP or number)")
    elif city and not fuzzy_contains(text, city, 0.8):
        drop("city", "city not found in source text")

    state = out.get("state")
    if state:
        abbr = normalize_state(state)
        if not abbr:
            drop("state", "unrecognized state")
        elif not state_in_text(text, abbr):
            drop("state", "state not explicitly mentioned (inferred states are not kept)")
        else:
            out["state"] = abbr

    count = out.get("property_count")
    if count is not None and not number_in_text(text, int(count)):
        drop("property_count", "property count not found in source text")

    return out, corrections


_EMAIL_FIND = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
_PHONE_FIND = re.compile(r"(?<!\d)(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)")


def pattern_contacts(text: str) -> dict:
    """Deterministic email/phone detection. Exact patterns are a job for code, not the LLM
    (the model sometimes omits a phone it clearly saw — docs/AI_FAILURES.md F-02)."""
    out = {}
    if m := _EMAIL_FIND.search(text):
        out["email"] = m.group(0).rstrip(".").lower()
    if m := _PHONE_FIND.search(text):
        out["phone"] = m.group(0).strip()
    return out


def ground_quotes(quotes: list[str], text: str) -> tuple[list[str], int]:
    """Keep only evidence quotes that appear (fuzzily) in the text. Returns (kept, removed_count)."""
    kept = [q for q in quotes if q and fuzzy_contains(text, q, 0.8)]
    return kept, len(quotes) - len(kept)
