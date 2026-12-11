"""Shared fixtures. Unit/integration tests use a FAKE LLM (clearly mocked) and an
isolated SQLite database. Live model tests live in tests/live and are opt-in."""
from __future__ import annotations

import hashlib
import json
import os
import tempfile
from pathlib import Path

os.environ["ENVIRONMENT"] = "test"
os.environ["ENABLE_WORKER"] = "false"
os.environ["JWT_SECRET"] = "test-secret-not-for-production-0123456789"
_tmp = Path(tempfile.mkdtemp(prefix="lb-tests-"))
os.environ["DATABASE_URL"] = f"sqlite:///{(_tmp / 'test.db').as_posix()}"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.agents.llm import ChatResponse, LLMUnavailable, set_llm_override  # noqa: E402
from app.core.database import Base, SessionLocal, get_engine, init_engine  # noqa: E402
from app.models import User  # noqa: E402
from app.security.passwords import hash_password  # noqa: E402
from app.security.rate_limit import limiter  # noqa: E402

ADMIN_PW = "admin-password-123"
REVIEWER_PW = "reviewer-password-123"


DEFAULT_EXTRACTION = {
    "customer_name": "Avery Fernwood", "customer_type": "homeowner", "email": "avery@example.com", "phone": None,
    "requested_service": "mow my lawn", "service_category": "lawn_mowing", "city": "Freehold", "state": "NJ",
    "zip_code": "07728", "property_type": "house", "property_count": None, "budget": None, "frequency": "weekly",
    "requested_date": "this week", "urgency": "high", "purchase_intent": "active_service_request",
    "is_existing_customer": False, "additional_requirements": [], "language": "en",
    "evidence": [{"field": "city", "quote": "Freehold"}],
}
DEFAULT_CLASSIFICATION = {
    "classification": "active_service_request", "service_category": "lawn_mowing", "urgency": "high",
    "is_commercial": False, "confidence": "high", "explanation": "Customer asks for weekly mowing.",
    "evidence_quotes": ["mow my lawn"],
}
DEFAULT_DISCOVERY = {
    "prospect_type": "apartment_complex", "has_outdoor_grounds": True,
    "property_features": [{"feature": "common areas", "evidence": "outdoor common areas"},
                          {"feature": "landscaping", "evidence": "landscaped entrance beds"}],
    "potential_services": ["commercial_maintenance", "mulching"], "recurring_opportunity": "yes",
    "purchase_intent": "unknown", "purchase_intent_evidence": None, "missing_information": ["lot size"],
    "opportunity_summary": "Apartment complex with landscaped common areas.", "fit_assessment": "strong",
}
DEFAULT_FOLLOWUP = {"subject": "Your lawn request", "draft": "Hi Avery, thanks for reaching out... The Lawn Buddies Team",
                    "sources_used": ["services"]}
DEFAULT_CHAT = {"reply": "Thanks! What town is the property in?",
                "captured": {"requested_service": "lawn care", "service_category": "lawn_maintenance"}}


class FakeLLM:
    """Deterministic stand-in for Ollama. Responses are keyed by output schema title.
    `script` lets a test queue raw responses (e.g. invalid JSON) for a schema."""

    model = "fake-llm"

    def __init__(self) -> None:
        self.responses = {
            "ExtractionOutput": DEFAULT_EXTRACTION, "ClassificationOutput": DEFAULT_CLASSIFICATION,
            "DiscoveryOutput": DEFAULT_DISCOVERY, "FollowupOutput": DEFAULT_FOLLOWUP, "ChatTurnOutput": DEFAULT_CHAT,
        }
        self.script: dict[str, list[str]] = {}
        self.calls: list[str] = []
        self.unavailable = False

    def chat(self, messages, schema=None) -> ChatResponse:
        if self.unavailable:
            raise LLMUnavailable("Ollama is not reachable (simulated)")
        title = (schema or {}).get("title", "")
        self.calls.append(title)
        if self.script.get(title):
            return ChatResponse(content=self.script[title].pop(0), model=self.model, duration_ms=1)
        return ChatResponse(content=json.dumps(self.responses[title]), model=self.model, duration_ms=1)

    def embed(self, texts):
        if self.unavailable:
            raise LLMUnavailable("Ollama is not reachable (simulated)")
        out = []
        for t in texts:
            words = t.lower().split()
            vec = [0.0] * 64
            for w in words:
                vec[int(hashlib.md5(w.encode()).hexdigest(), 16) % 64] += 1.0
            out.append(vec)
        return out


@pytest.fixture()
def fake_llm():
    llm = FakeLLM()
    set_llm_override(llm)
    yield llm
    set_llm_override(None)


@pytest.fixture(autouse=True)
def fresh_db():
    init_engine()
    from app import models  # noqa: F401

    Base.metadata.drop_all(get_engine())
    Base.metadata.create_all(get_engine())
    limiter.reset()
    db = SessionLocal()
    db.add(User(name="Admin", email="admin@example.com", password_hash=hash_password(ADMIN_PW), role="admin"))
    db.add(User(name="Reviewer", email="reviewer@example.com", password_hash=hash_password(REVIEWER_PW), role="reviewer"))
    db.commit()
    db.close()
    yield


@pytest.fixture()
def db():
    s = SessionLocal()
    yield s
    s.close()


@pytest.fixture()
def client():
    from app.main import app

    with TestClient(app) as c:
        yield c


def _login(client: TestClient, email: str, pw: str) -> TestClient:
    r = client.post("/api/auth/login", json={"email": email, "password": pw})
    assert r.status_code == 200, r.text
    client.headers.update({"X-Requested-With": "lead-engine"})
    return client


@pytest.fixture()
def admin_client(client):
    return _login(client, "admin@example.com", ADMIN_PW)


@pytest.fixture()
def reviewer_client(client):
    return _login(client, "reviewer@example.com", REVIEWER_PW)
