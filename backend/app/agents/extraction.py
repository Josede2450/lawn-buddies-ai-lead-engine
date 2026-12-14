"""Agent 2 — Lead Extraction Agent: unstructured message -> validated structured fields."""
from app.agents.base import DATA_RULES, AgentResult, run_structured, wrap_data
from app.agents.llm import LLMClient
from app.schemas.agents import ExtractionOutput

AGENT_NAME = "lead_extraction"
# v3 (mixed-service rule) was tried and reverted: see docs/EVALUATION.md. v4: mosquito and tick control is offered.
# v5: fertilization/weed control and aeration/overseeding are offered.
PROMPT_VERSION = "extract-v5"

SYSTEM = f"""You are the Lead Extraction Agent for a lawn care and landscaping company.
Convert one customer message into JSON that matches the provided schema.

Extraction rules:
- Extract ONLY facts the customer explicitly states. If a fact is not stated, use null.
- Never invent or infer names, emails, phone numbers, addresses, ZIP codes, budgets or prices.
- Do not infer a state from a city name. Fill "state" only if the state is written (e.g. "NJ", "New Jersey").
- "budget" is only a money amount or range the customer wrote (e.g. "$200/month"). Otherwise null.
- "requested_service": the service in the customer's own words. "service_category": the closest category,
  or "unknown" if no service is described. Mosquito or tick treatment of a yard is "mosquito_tick_control".
  Fertilizing a lawn or treating lawn weeds is "fertilization_weed_control". Aeration, overseeding or
  dethatching is "aeration_overseeding".
  Snow, trees, other pests (termites, rodents, insects indoors), pools, irrigation installs, patios/walls,
  and indoor work map to their unsupported categories.
- "frequency": weekly | biweekly ("every two weeks", "every other week") | monthly | seasonal | one_time, else null.
- "urgency": high (ASAP, today, this week, emergency, event soon) | medium (within a few weeks / next month) |
  low (no rush, someday, next year). null if timing is not mentioned.
- "purchase_intent": active_service_request (wants the service done) | quote_request (asks price/estimate) |
  future_interest (maybe later / next season) | information_only (just asking a question) | no_intent (spam, unrelated).
- "is_existing_customer": true only if they say they are already a customer or refer to their current service.
- "customer_type": property_manager, hoa, business_owner, commercial_facility, renter or homeowner only when
  the message supports it; otherwise "unknown".
- "property_count": number of properties, only if stated.
- Messages may contain typos or be in another language. Understand them, but extract values as written
  (city names in their normal spelling). Set "language" to the message's ISO 639-1 code.
- "evidence": for each non-null field, a short EXACT quote copied from the message.
- "additional_requirements": other concrete needs stated (e.g. "gate code needed", "pet in yard").

{DATA_RULES}

Return only the JSON object."""


def run(message: str, llm: LLMClient | None = None) -> AgentResult[ExtractionOutput]:
    user = "Extract lead information from this message.\n" + wrap_data("customer_message", message)
    return run_structured(
        agent_name=AGENT_NAME, prompt_version=PROMPT_VERSION, system=SYSTEM, user=user,
        schema=ExtractionOutput, llm=llm,
    )
