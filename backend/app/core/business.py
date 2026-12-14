"""Demonstration business configuration.

IMPORTANT: These services, towns and weights are *demonstration assumptions*
created for this prototype. They are NOT verified Lawn Buddies policies.
Defaults live here; admins can override services, service areas and scoring
weights at runtime (stored in the app_settings table).
"""
import re

SUPPORTED_SERVICES: dict[str, str] = {
    "lawn_mowing": "Lawn mowing",
    "lawn_maintenance": "Lawn maintenance (recurring care)",
    "landscaping": "Landscaping / garden beds / planting",
    "yard_cleanup": "Yard cleanup (spring/fall)",
    "leaf_removal": "Leaf removal",
    "hedge_trimming": "Hedge and shrub trimming",
    "mulching": "Mulching",
    "commercial_maintenance": "Commercial property grounds maintenance",
    "mosquito_tick_control": "Mosquito and tick control (outdoor yard treatment)",
    "fertilization_weed_control": "Lawn fertilization and weed control",
    "aeration_overseeding": "Aeration and overseeding",
}

# Categories the AI may return that the demo business does NOT offer.
UNSUPPORTED_SERVICES: dict[str, str] = {
    "snow_removal": "Snow removal",
    "tree_removal": "Tree removal / large tree work",
    "pest_control": "Pest control / extermination (other than outdoor mosquito and tick treatment)",
    "pool_service": "Pool cleaning or repair",
    "irrigation_install": "Irrigation system installation",
    "hardscaping_construction": "Hardscaping / construction (patios, retaining walls)",
    "indoor_service": "Indoor / non-outdoor service",
    "other_unsupported": "Other service not offered",
}

# Services the small local model tends to file under the wrong (often unsupported) category.
# Code corrects the category when the customer's own words clearly name one of these offered services.
_KEYWORD_SERVICES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bmosquito(?:e?s)?\b|\bticks?\b", re.I), "mosquito_tick_control"),
    (re.compile(r"\bfertili[sz]\w*|\bweed[- ]?(?:control|killer|treatment|prevention|and feed)|\bcrabgrass\b"
                r"|\bpre-?emergent\b|\bweeds? (?:in|all over) (?:my|the) (?:lawn|grass|yard)", re.I),
     "fertilization_weed_control"),
    (re.compile(r"\baerat\w*|\bover-?seed\w*|\bdethatch\w*", re.I), "aeration_overseeding"),
]


def keyword_service(text: str | None) -> str | None:
    """The offered service clearly named in the customer's words, if any (first match wins)."""
    if not text:
        return None
    for pattern, category in _KEYWORD_SERVICES:
        if pattern.search(text):
            return category
    return None


def corrected_category(current: str | None, text: str | None) -> str | None:
    """Replace a missing or unsupported category when the text clearly names an offered keyword service."""
    if current in SUPPORTED_SERVICES:
        return None
    return keyword_service(text)


ALL_SERVICE_CATEGORIES = [*SUPPORTED_SERVICES, *UNSUPPORTED_SERVICES, "unknown"]

# Demonstration service area: towns in Monmouth, Middlesex, Ocean and Bergen
# counties (NJ). Town -> ZIP codes. Real public geography; the *coverage* is assumed.
SERVICE_AREA: dict[str, list[str]] = {
    # Monmouth County
    "Freehold": ["07728"], "Marlboro": ["07746"], "Manalapan": ["07726"], "Holmdel": ["07733"],
    "Middletown": ["07748"], "Red Bank": ["07701"], "Long Branch": ["07740"], "Asbury Park": ["07712"],
    "Colts Neck": ["07722"], "Howell": ["07731"], "Matawan": ["07747"], "Aberdeen": ["07747"],
    "Hazlet": ["07730"], "Wall": ["07719"], "Oakhurst": ["07755"], "Eatontown": ["07724"],
    "Neptune": ["07753"], "Keyport": ["07735"],
    # Middlesex County
    "Old Bridge": ["08857"], "East Brunswick": ["08816"], "Edison": ["08817", "08820", "08837"],
    "New Brunswick": ["08901"], "Piscataway": ["08854"], "Woodbridge": ["07095"], "Sayreville": ["08872"],
    "South Amboy": ["08879"], "Perth Amboy": ["08861"], "Monroe Township": ["08831"],
    "North Brunswick": ["08902"], "Metuchen": ["08840"],
    # Ocean County
    "Toms River": ["08753"], "Brick": ["08723"], "Lakewood": ["08701"], "Jackson": ["08527"],
    # Bergen County
    "Paramus": ["07652"], "Hackensack": ["07601"], "Ridgewood": ["07450"], "Teaneck": ["07666"],
    "Fort Lee": ["07024"], "Englewood": ["07631"],
}
SERVICE_STATE = "NJ"

INBOUND_WEIGHTS: dict[str, int] = {
    "supported_service": 25,
    "service_area": 20,
    "purchase_intent": 20,
    "urgency": 10,
    "recurring_service": 10,
    "contact_completeness": 10,
    "budget": 5,
}

OUTBOUND_WEIGHTS: dict[str, int] = {
    "property_characteristics": 30,
    "service_match": 25,
    "recurring_potential": 20,
    "service_area": 15,
    "information_completeness": 10,
}

PRIORITY_THRESHOLDS = {"hot": 75, "warm": 45}  # cold is everything below warm

RECURRING_FREQUENCIES = {"weekly", "biweekly", "monthly", "seasonal"}

CLASSIFICATIONS = [
    "active_service_request",
    "quote_request",
    "general_inquiry",
    "future_interest",
    "existing_customer",
    "commercial_opportunity",
    "unsupported_service",
    "spam",
    "ambiguous",
    "human_review_required",
]

QUALIFICATION_STATUSES = [
    "pending",
    "qualified",
    "needs_review",
    "existing_customer",
    "disqualified",
    "spam",
    "processing_failed",
]
