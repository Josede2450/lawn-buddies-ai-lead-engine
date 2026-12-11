"""Exact, deterministic service-area validation (never delegated to the LLM).

Unknown location != unsupported location: if nothing usable was provided the
status is "unknown", which is not penalized as out-of-area.
"""
from __future__ import annotations

from dataclasses import dataclass
from difflib import get_close_matches

from app.services.grounding import normalize_state

ONLY_NJ = "We currently only operate in New Jersey."


def is_nj_zip(zip_code: str) -> bool:
    """Every New Jersey ZIP code falls between 07001 and 08989."""
    z = zip_code.strip()[:5]
    return len(z) == 5 and z.isdigit() and "07001" <= z <= "08989"


@dataclass
class AreaResult:
    status: str  # in_area | out_of_area | unknown | conflict
    explanation: str
    matched_town: str | None = None


def check_service_area(
    city: str | None,
    state: str | None,
    zip_code: str | None,
    service_area: dict[str, list[str]],
    service_state: str = "NJ",
) -> AreaResult:
    zip_to_town = {z: town for town, zips in service_area.items() for z in zips}
    towns_lower = {t.lower(): t for t in service_area}
    st = normalize_state(state) if state else None

    town_match = None
    if city:
        c = city.strip().lower().replace("twp", "township").replace(".", "")
        town_match = towns_lower.get(c) or towns_lower.get(c.removesuffix(" township").strip())
        if not town_match:
            close = get_close_matches(c, list(towns_lower), n=1, cutoff=0.85)  # typo tolerance
            town_match = towns_lower[close[0]] if close else None

    if st and st != service_state:
        return AreaResult("out_of_area", f"State {st} is outside New Jersey. {ONLY_NJ}")

    if zip_code:
        zip_match = zip_to_town.get(zip_code)
        if zip_match and town_match and zip_match != town_match and zip_code not in service_area.get(town_match, []):
            # Some towns share ZIPs (e.g. Matawan/Aberdeen), so it is only a conflict if the ZIPs truly disagree.
            return AreaResult(
                "conflict", f"City '{city}' and ZIP {zip_code} point to different towns; needs confirmation.", town_match
            )
        if zip_match or is_nj_zip(zip_code):
            return AreaResult("in_area", f"ZIP {zip_code} is in New Jersey, which we serve.", zip_match or town_match)
        return AreaResult("out_of_area", f"ZIP {zip_code} is not a New Jersey ZIP code. {ONLY_NJ}")
    if town_match:
        return AreaResult("in_area", f"'{city}' matches served town {town_match}.", town_match)
    if city and st == service_state:
        return AreaResult("in_area", f"'{city}' is in New Jersey, which we serve.")
    if city:
        return AreaResult("unknown", f"Can't tell whether '{city}' is in New Jersey; ask for the 5-digit ZIP code.")
    return AreaResult("unknown", "No location provided — not treated as out of area.")
