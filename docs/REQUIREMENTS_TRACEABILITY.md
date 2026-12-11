# Requirements traceability

Status key:
- **Verified**: implemented, and exercised by an automated test, the live model, or browser testing (by Claude Code; see TEST_RESULTS.md).
- **Implemented**: code exists and is covered by unit tests or code review, but was not separately exercised end to end.
- **Partial**: some of the requirement is met; the gap is stated.
- **Not done**: out of scope for the time box; stated, not hidden.

## Employer assignment (PDF)

| Requirement | Where | Status |
|---|---|---|
| Working prototype that finds or captures leads, sorts them, stores them securely | Whole app | Verified (E2E `lead-flow.spec.ts`, browser testing) |
| Zip with README and sample data, no API keys | `Jose_De_Jesus_Lawn_Buddies_AI_Lead_Engine.zip`, `sample_data/` | Verified (secret scan and clean-copy check, TEST_RESULTS.md) |
| README: what and why / how to run / AI vs code / next steps | `README.md` §1–4 | Done |
| AI tools used + one AI mistake and how it was caught | `README.md`, `docs/AI_USAGE.md`, `docs/AI_FAILURES.md` | Done |
| Free / local tools only; mock data | Ollama, open-weight models, synthetic data | Verified (no paid service, no keys) |

## Functional

| Requirement | Where | Status |
|---|---|---|
| Inbound web contact form | `/capture` Contact form → `POST /api/public/contact` | Verified (API tests) |
| AI chatbot as the public home page, autonomous replies (streamed), no sign-in | `/`, `components/assistant/`, `POST /api/public/chat/{id}/stream` | Verified (API tests; E2E with the live model at 1440 px; layout at 390 / 768 / 1440) |
| Chat creates and updates leads automatically, no submit or approval | `services/chat.py` `sync_lead` | Verified (API tests with mocked model; E2E with the live model) |
| Assistant asks for timing, books the appointment, shows an animated confirmation | `services/scheduling.py`, `components/assistant/booking.tsx` | Verified (unit and API tests; E2E with the live model) |
| Admin panel shows booked appointments | `/appointments`, dashboard panel, `/api/appointments` | Verified (API tests; E2E) |
| Optional human handoff that never blocks the AI | `POST /api/public/chat/{id}/handoff` | Verified (API test and E2E) |
| Customers cannot see scores, classifications or other records | `chat.public_view`, staff routes require auth | Verified (API test on response keys; E2E signed-out redirect) |
| Simulated SMS / email / social channels, clearly labeled | Message & channels tab, `sms_simulated` etc. sources | Verified (labeled "simulated" in UI and API) |
| CSV / JSON import with validation and limits | `services/files.py`, `/api/capture/import`, `/api/discovery/import` | Verified (unit and API tests) |
| Outbound discovery over a synthetic directory | `/finder`, Discovery agent, `sample_data/business_directory_demo.json` | Verified (browser: 50 records analyzed; evaluation: 15 labeled records) |
| Persist before AI; background processing; restart-safe | `services/intake.py`, `services/worker.py` | Verified (tests; status persisted across backend restarts in browser testing) |
| Extraction agent with strict schema, retries, no fabrication | `agents/extraction.py`, `agents/base.py` | Verified (unit + live tests) |
| Classification agent (10 classes) | `agents/classification.py` | Verified (live tests, evaluation) |
| Conversational capture agent | `agents/conversation.py` | Implemented (mocked API tests; manual live use, not a dedicated live test) |
| Follow-up drafts, never sent automatically | `agents/followup.py`, lead page | Verified (browser: draft shown "not sent"; no send code exists) |
| RAG over a local knowledge base, sources shown | `rag/store.py`, `knowledge_base/` | Verified (index build 41/41 embedded; retrieval test in browser) |
| Deterministic scoring, separate inbound/outbound profiles, configurable weights | `scoring/engine.py`, Settings | Verified (unit tests; settings API tests) |
| Hot ≥ 75 / Warm 45–74 / Cold below | `scoring/engine.py` | Verified. Note: the brief said "Cold < 44", which leaves a gap at 44; implemented as Cold < 45. |
| Qualification statuses incl. spam, existing customer, failed | `scoring/engine.py` | Verified (unit tests, evaluation) |
| Service-area check: all New Jersey ZIPs served, other states declined, unknown ≠ out of area, town/ZIP conflicts | `scoring/service_area.py` | Verified (unit tests; live chat with 10001, 07102, 08002) |
| Duplicate detection, linked not dropped | `services/dedupe.py` | Verified (API + regression tests) |
| Next-action rules | `scoring/actions.py` | Verified (unit tests) |
| Manual corrections with provenance, rescore without AI | `PATCH /api/leads/{id}`, `rescore_lead` | Verified (API tests) |
| Lead management: table, filters, sort, search, pagination, detail, status, delete, CSV export | `/leads`, `/leads/[id]` | Verified (API tests, E2E, browser) |
| Dashboard with charts | `/dashboard` (Recharts) | Verified (browser at 390/768/1440) |
| Conversations, AI Processing, Knowledge Base, AI Evaluation, Activity Logs, Settings pages | `frontend/app/(app)/*` | Verified (Playwright renders every page at 3 widths with no console errors) |
| Loading, empty and error states | `components/app/bits.tsx`, every page | Verified (empty dashboard seen in browser; error states coded on every page) |

## AI quality and evaluation

| Requirement | Where | Status |
|---|---|---|
| Synthetic data with fixed seed; demo / dev / evaluation separation | `scripts/generate_synthetic_data.py` (seed 42), `scripts/build_eval_datasets.py` | Done |
| Labeled evaluation data | `evaluation_data/` (42 inbound + 15 outbound) | Partial: labels authored with the AI coding assistant, **pending independent human review** |
| Real evaluation with metrics, nothing fabricated | `evaluation/runner.py`, `reports/*.json`, `/evaluation` | Verified (6 stored runs) |
| Processes new, unseen messages dynamically | Live model on every submission | Verified (E2E uses a per-run randomized message; live tests use fresh messages) |
| No hardcoded AI responses | — | Verified by design: the only fixed texts are the greeting, handoff confirmation, error message, out-of-area note and the booking question/confirmation; staff see them labeled in Conversations |
| Hallucination controls | Grounding, regex contacts, strict schemas | Verified (raw → grounded hallucination rate 0.022 → 0.0 in final 7B run) |
| Prompt-injection safeguards | `security/sanitize.py`, `agents/base.py`, scoring rules | Verified (unit tests, live test, 3/3 evaluation cases) |
| No hidden chain-of-thought exposed | Only concise explanations and quotes are requested and stored | Done |

## Security

| Requirement | Where | Status |
|---|---|---|
| Authentication, roles | `security/deps.py`, `api/auth.py` | Verified (API tests, E2E redirect) |
| Argon2 password hashing | `security/passwords.py` | Verified (unit test) |
| CORS restricted; localhost binding | `main.py`, start scripts | Implemented |
| Rate limits | `security/rate_limit.py` | Verified (API test) |
| CSV formula-injection protection | `security/sanitize.py::csv_safe` | Verified (unit test) |
| Audit logs without personal data | `services/audit.py` | Verified (unit test) |
| Deletion (lead, all demo data) | `DELETE /api/leads/{id}`, `/api/settings/reset-data` | Verified (API tests) |
| No secrets in submission | `.gitignore`, ZIP exclusions | Verified (secret scan) |
| Do not claim SQLite is encrypted | SECURITY.md "Known limitations" | Done |

## Testing and delivery

| Requirement | Where | Status |
|---|---|---|
| Unit + integration tests | `backend/tests` (69) | Verified |
| Live Ollama tests | `backend/tests/live` (12) | Verified (11 passed, 1 documented xfail) |
| E2E tests | `frontend/e2e` (Playwright, installed Chrome) | Verified (3 flow tests + 3 responsive tests) |
| Reproducible on another machine | `scripts/setup.*`, pinned `requirements.txt`, `package-lock.json` | Partial: clean-copy check on this machine only (see TEST_RESULTS.md); not tested on macOS/Linux |
| Docker Compose (optional) | — | Not done (reason in ARCHITECTURE.md) |
| Docs set | `docs/` | Done |
