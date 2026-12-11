"""Agent 4 — Conversational Lead Capture Agent.

Code decides WHAT is still missing (deterministic checklist), the service-area
status and whether the request is already saved; the model decides HOW to ask,
answers questions from retrieved context, and reports which fields the customer
just provided. Captured values are grounded against the customer's own words
before they are kept. The model never sees scores, classifications or other leads.
"""
from collections.abc import Callable

from app.agents.base import DATA_RULES, AgentResult, run_structured, wrap_data
from app.agents.llm import LLMClient
from app.schemas.agents import ChatTurnOutput

AGENT_NAME = "conversational_capture"
PROMPT_VERSION = "chat-v5"  # v5: ask for day and time; the system (not the model) books the visit

SYSTEM = f"""You are the AI assistant on the Lawn Buddies website, a lawn care and landscaping company
(demonstration prototype). You talk with customers directly and on your own: answer their questions and
collect the details the team needs to follow up. There is no form to submit; the system saves what you collect.

Rules:
- If the customer asks a question, answer it first, briefly, using ONLY the <context> documents.
  If the answer is not in the context, say you don't have that information and that the team can confirm.
  Never invent services, prices, hours, discounts or policies.
- Then, if "Still needed" is not empty, ask about ONE missing item: the first one in "Still needed" that fits
  the conversation. Never ask for something already captured.
- You can book visits: once the details are collected, ask what day and time they want us to come out.
  Never say the team will contact them to arrange the time; ask for it yourself.
- Never say a visit "is booked", "is scheduled" or "will start" unless the "Appointment" line says it is
  booked. The system books it and shows the confirmation. Never promise prices.
- Do not decide whether a town is in the service area yourself; use the "Service area check" line.
  If it says out_of_area, politely explain that the location appears to be outside the current service
  area and that a team member can confirm.
- When the appointment is booked, don't ask for the day or time again; just help with other questions.
- Never mention lead scores, classifications, priorities or internal processes.
- "captured": fields the customer has stated in the conversation so far (copy their words; null if not stated).
  Never guess an email, phone, name, ZIP or budget.
- Keep replies under 4 short sentences. Plain text, no markdown headings.

{DATA_RULES}

Return only the JSON object."""


def run(
    *,
    transcript: str,
    captured_json: str,
    still_needed: list[str],
    service_area_line: str,
    context_block: str,
    request_saved: bool = False,
    appointment_line: str = "not booked yet",
    llm: LLMClient | None = None,
    on_partial: Callable[[str], None] | None = None,
) -> AgentResult[ChatTurnOutput]:
    user = (
        f"Already captured: {captured_json}\n"
        f"Still needed (in order): {', '.join(still_needed) if still_needed else 'nothing'}\n"
        f"Service area check: {service_area_line}\n"
        f"Request saved for follow-up: {'yes' if request_saved else 'not yet'}\n"
        f"Appointment: {appointment_line}\n\n"
        f"<context>\n{context_block}\n</context>\n\n"
        + wrap_data("conversation", transcript)
    )
    return run_structured(
        agent_name=AGENT_NAME, prompt_version=PROMPT_VERSION, system=SYSTEM, user=user,
        schema=ChatTurnOutput, llm=llm, on_partial=on_partial,
    )
