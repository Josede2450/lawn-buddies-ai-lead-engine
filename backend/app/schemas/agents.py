"""Strict output contracts for every AI agent.

The JSON Schema of each model is passed to Ollama's structured-output `format`
parameter, and the response is validated again with Pydantic (`extra="forbid"`).
Missing facts must be null — never guessed.
"""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ServiceCategory = Literal[
    "lawn_mowing", "lawn_maintenance", "landscaping", "yard_cleanup", "leaf_removal",
    "hedge_trimming", "mulching", "commercial_maintenance", "mosquito_tick_control",
    "fertilization_weed_control", "aeration_overseeding",
    "snow_removal", "tree_removal", "pest_control", "pool_service", "irrigation_install",
    "hardscaping_construction", "indoor_service", "other_unsupported", "unknown",
]

Classification = Literal[
    "active_service_request", "quote_request", "general_inquiry", "future_interest",
    "existing_customer", "commercial_opportunity", "unsupported_service", "spam",
    "ambiguous", "human_review_required",
]

CustomerType = Literal[
    "homeowner", "renter", "property_manager", "business_owner", "hoa", "commercial_facility", "unknown"
]
Frequency = Literal["one_time", "weekly", "biweekly", "monthly", "seasonal"]
Urgency = Literal["high", "medium", "low"]
PurchaseIntent = Literal["active_service_request", "quote_request", "future_interest", "information_only", "no_intent"]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EvidenceItem(_Strict):
    field: str = Field(description="Name of the extracted field this quote supports")
    quote: str = Field(description="Exact short quote copied from the customer message")


class ExtractionOutput(_Strict):
    customer_name: str | None = Field(None, description="Only if the customer explicitly states a name")
    customer_type: CustomerType = "unknown"
    email: str | None = None
    phone: str | None = None
    requested_service: str | None = Field(None, description="Service in the customer's own words")
    service_category: ServiceCategory = "unknown"
    city: str | None = None
    state: str | None = Field(None, description="Only if explicitly mentioned; do not infer from city")
    zip_code: str | None = None
    property_type: str | None = None
    property_count: int | None = None
    budget: str | None = Field(None, description="Only an amount or range the customer actually states")
    frequency: Frequency | None = None
    requested_date: str | None = Field(None, description="Timing phrase as stated, e.g. 'next Monday'")
    urgency: Urgency | None = None
    purchase_intent: PurchaseIntent | None = None
    is_existing_customer: bool = False
    additional_requirements: list[str] = Field(default_factory=list)
    language: str = Field("en", description="ISO 639-1 code of the message language")
    evidence: list[EvidenceItem] = Field(default_factory=list)

    @field_validator("property_count")
    @classmethod
    def _non_negative(cls, v: int | None) -> int | None:
        if v is not None and (v < 0 or v > 100000):
            raise ValueError("property_count out of range")
        return v


class ClassificationOutput(_Strict):
    classification: Classification
    service_category: ServiceCategory = "unknown"
    urgency: Urgency | None = None
    is_commercial: bool = False
    confidence: Literal["low", "medium", "high"]
    explanation: str = Field(description="One or two sentences grounded in the message")
    evidence_quotes: list[str] = Field(default_factory=list, description="Short exact quotes from the message")

    @field_validator("explanation")
    @classmethod
    def _bounded(cls, v: str) -> str:
        return v.strip()[:600]


ProspectType = Literal[
    "apartment_complex", "hotel", "restaurant", "office_building", "shopping_center", "school",
    "property_management_company", "residential_property", "hoa_community", "industrial_facility",
    "medical_facility", "religious_facility", "retail_store", "online_or_virtual_business", "other",
]


class FeatureItem(_Strict):
    feature: str
    evidence: str = Field(description="Exact phrase from the record supporting this feature")


class DiscoveryOutput(_Strict):
    prospect_type: ProspectType
    has_outdoor_grounds: bool | None = Field(description="null if the record does not say")
    property_features: list[FeatureItem] = Field(default_factory=list)
    potential_services: list[ServiceCategory] = Field(default_factory=list)
    recurring_opportunity: Literal["yes", "no", "unknown"]
    purchase_intent: Literal["unknown", "expressed"] = "unknown"
    purchase_intent_evidence: str | None = None
    missing_information: list[str] = Field(default_factory=list)
    opportunity_summary: str
    fit_assessment: Literal["strong", "possible", "poor", "unclear"]


class FollowupOutput(_Strict):
    subject: str
    draft: str = Field(description="Message draft for a human to review. Never claims it was sent.")
    sources_used: list[str] = Field(default_factory=list, description="Knowledge document ids actually used")


class ChatCaptured(_Strict):
    customer_name: str | None = None
    email: str | None = None
    phone: str | None = None
    requested_service: str | None = None
    service_category: ServiceCategory | None = None
    city: str | None = None
    state: str | None = None
    zip_code: str | None = None
    property_type: str | None = None
    frequency: Frequency | None = None
    requested_date: str | None = None
    budget: str | None = None


class ChatTurnOutput(_Strict):
    reply: str = Field(description="Next message to the customer: friendly, at most 3 sentences")
    captured: ChatCaptured = Field(default_factory=ChatCaptured)
