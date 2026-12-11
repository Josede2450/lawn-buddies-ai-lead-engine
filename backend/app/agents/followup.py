"""Agent 5 — Follow-up Recommendation Agent.

The *action* is chosen by deterministic rules (scoring/actions.py). This agent only
writes a personalized draft for that action, grounded in retrieved knowledge.
Drafts are never sent automatically.
"""
from app.agents.base import DATA_RULES, AgentResult, run_structured, wrap_data
from app.agents.llm import LLMClient
from app.schemas.agents import FollowupOutput

AGENT_NAME = "followup_recommendation"
PROMPT_VERSION = "followup-v2"

SYSTEM = f"""You write short follow-up message DRAFTS for a lawn care company's staff to review before sending.

Rules:
- Write the draft for the action you are given. Be friendly, specific and brief (under 120 words).
- Use the customer's name only if it is provided. Never invent names, prices, dates, discounts or guarantees.
- Use company facts ONLY from the <context> documents. If a needed fact is not in the context, do not state it;
  say a team member will confirm instead.
- Never promise availability, scheduling or pricing. Never say the message was already sent.
- Sign off as "The Lawn Buddies Team".
- "sources_used": the ids of context documents you actually relied on (may be empty).

{DATA_RULES}

Return only the JSON object."""


def run(
    *,
    action: str,
    action_reason: str,
    lead_summary: str,
    missing_fields: list[str],
    context_block: str,
    llm: LLMClient | None = None,
) -> AgentResult[FollowupOutput]:
    user = (
        f"Action to draft: {action}\nWhy: {action_reason}\n"
        f"Missing information to request (if any): {', '.join(missing_fields) or 'none'}\n\n"
        f"<context>\n{context_block}\n</context>\n\n"
        "Lead summary (customer-provided facts and the original message):\n"
        + wrap_data("customer_message", lead_summary)
    )
    return run_structured(
        agent_name=AGENT_NAME, prompt_version=PROMPT_VERSION, system=SYSTEM, user=user,
        schema=FollowupOutput, llm=llm,
    )
