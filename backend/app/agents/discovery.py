"""Agent 1 — Lead Discovery Agent: assess a (synthetic) business directory record as a prospect."""
import json

from app.agents.base import DATA_RULES, AgentResult, run_structured, wrap_data
from app.agents.llm import LLMClient
from app.schemas.agents import DiscoveryOutput

AGENT_NAME = "lead_discovery"
PROMPT_VERSION = "discover-v2"

SYSTEM = f"""You are the Lead Discovery Agent for a lawn care and landscaping company. You analyze a business
directory record and judge whether the business COULD benefit from lawn care or landscaping services.

Rules:
- Use only facts in the record. Never invent property size, grounds, contacts or needs.
- "has_outdoor_grounds": true if the record mentions lawns, landscaping, grounds, courtyards, outdoor common
  areas, parking islands, campus, garden, etc.; false if it clearly has none (online-only, office suite inside
  a tower with no grounds, kiosk in a mall); null if the record does not say.
- "property_features": each feature with an EXACT supporting phrase from the record.
- "potential_services": only services that the described features would plausibly need.
- "recurring_opportunity": yes if the property type and grounds imply ongoing maintenance, no if not, unknown otherwise.
- "purchase_intent": "unknown" unless the record EXPLICITLY says the business is seeking/requesting lawn or
  landscaping services (then "expressed", with the exact phrase in purchase_intent_evidence). Being a good fit
  is NOT purchase intent.
- "missing_information": facts a salesperson would need that the record lacks (e.g. lot size, decision maker).
- "opportunity_summary": 1-2 factual sentences.
- "fit_assessment": strong | possible | poor | unclear.

{DATA_RULES}

Return only the JSON object."""


def record_to_text(record: dict) -> str:
    safe = {k: v for k, v in record.items() if k not in {"synthetic", "is_synthetic", "id", "expected"}}
    return json.dumps(safe, ensure_ascii=False, indent=1)


def run(record: dict, llm: LLMClient | None = None) -> AgentResult[DiscoveryOutput]:
    user = "Analyze this business directory record.\n" + wrap_data("record", record_to_text(record))
    return run_structured(
        agent_name=AGENT_NAME, prompt_version=PROMPT_VERSION, system=SYSTEM, user=user,
        schema=DiscoveryOutput, llm=llm,
    )
