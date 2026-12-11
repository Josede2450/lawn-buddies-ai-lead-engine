# Lawn Buddies — AI Lead Engine

A working prototype that **captures and finds leads for a local lawn care business, reads them with a local AI model, sorts them with transparent rules, and stores them securely.** It runs entirely on one computer and costs nothing: the AI is a free open-weight model served by [Ollama](https://ollama.com), and all data is clearly labeled synthetic.

> **Prototype notice.** All customers, businesses, service areas, prices and policies are invented for the demo. No real person's data was collected, scraped or stored. No real email, SMS or social message is ever sent. SMS, email and social channels are **simulated** input forms, not integrations.
>
> **One exception to "runs on one computer":** the optional microphone button in the chat uses the browser's built-in speech recognition, which Chrome processes on Google's servers. Typing works without it, and nothing else leaves the machine.

---

## 1. What I built and why

Lawn care companies get leads from many places (web forms, texts, emails, social DMs, chat), in free text, at all hours. Someone has to read each one, work out what the customer wants, check whether it's in the service area, and decide who to call first. Good leads go cold while that happens.

The app does that first pass automatically and shows its work:

| Workflow | What happens |
|---|---|
| **AI assistant (home page)** | Customers chat with the AI without signing in. It answers from the company knowledge base on its own and asks for what's missing. As soon as a conversation contains a service need or a contact detail, a lead is **created automatically**, then updated and re-scored as the customer adds details. No one has to approve or submit anything; "Contact a specialist" is optional. |
| **Appointment booking** | Once the service, a New Jersey location, a name and a contact are known, the assistant asks for a day and time, offers free slots, books the visit and shows an animated confirmation. Staff see it on the **Appointments** page and the dashboard. Day/time reading, office hours and double-booking checks are plain code. Demo only: nothing goes to a real calendar and no message is sent. |
| **Other inbound capture** | Web contact form API, free-text message box with simulated SMS / email / social channels, and CSV/JSON import. Every submission is **saved first**, then processed by a background worker. |
| **Outbound discovery** | Analyzes a *synthetic* local business directory (or your CSV/JSON) and judges which businesses could benefit from lawn care. It never claims a business wants to buy. |
| **Reading (AI)** | The local model extracts structured facts (service, location, contact, frequency, budget…), classifies intent, and drafts a follow-up. |
| **Checking (code)** | Every AI fact must appear in the customer's own words, or it is removed and logged. Contact details are also matched by regex. |
| **Deciding (code)** | Deterministic scoring (0–100), Hot / Warm / Cold priority, qualification status, service-area check, duplicate detection and the next action are all plain code with versioned rules. |
| **Managing** | Operations overview, searchable lead table, a lead detail page that separates *customer facts*, *AI interpretation* and *deterministic decision*, manual corrections, pipeline status, CSV export, audit log. |

**Why this design:** an LLM is good at reading messy language and bad at being consistent, exact or accountable. So the model only reads and writes text. Anything that affects money or priority (scores, service area, statuses) is code that a business owner can read and change in Settings. That keeps the system explainable ("why is this lead Hot?" has an exact answer), testable, and robust to prompt injection. The model *can* be tricked into a wrong label (the evaluation shows it happening), but it has no way to change a score, a status or any data.

### Five AI agents (all local, one model)

| Agent | Input → output | Never does |
|---|---|---|
| Discovery | Directory record → fit assessment and evidence | Claim purchase intent or invent contact info |
| Extraction | Message → validated fields and evidence quotes | Infer facts not written (e.g. state from ZIP) |
| Classification | Message + facts → one of 10 intents with a short explanation | Produce the score or priority |
| Conversational capture | Chat transcript + retrieved docs → streamed answer / next question | Promise prices or availability, or show scores |
| Follow-up | Lead + rule-chosen action + retrieved docs → draft for a human | Send anything (drafts are never sent) |

Details: [docs/AI_AGENTS.md](docs/AI_AGENTS.md) · Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

---

## 2. How to run it

**Requirements (all free):** Python 3.11+, Node.js 20+, [Ollama](https://ollama.com/download). About 7 GB disk for models. A GPU is optional: with a GPU a lead takes ~3–9 s, CPU-only is slower but works. Low-resource machines can switch to `qwen2.5:3b` in Settings (it is measurably less accurate; see evaluation).

```powershell
# Windows (PowerShell)
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1   # once: venv, npm, DB, admin, models, index
powershell -ExecutionPolicy Bypass -File scripts\start.ps1   # backend :8000 + frontend :3000
```

```bash
# macOS / Linux
bash scripts/setup.sh
bash scripts/start.sh
```

Open **http://127.0.0.1:3000**: that is the customer-facing AI assistant, no account needed. Staff go to **http://127.0.0.1:3000/login** and sign in as `admin@example.com` with the password the setup script printed (it is also in your local `.env`, which is generated with random secrets and never shipped).

**Try it in 2 minutes:**
1. On the home page, chat like a customer: *"I need weekly mowing at my house in Red Bank 07701"*, then give a made-up name and email. The assistant asks for a day and time: pick one, and the appointment is confirmed on screen. Sign in as staff and open **Appointments** and **All Leads**: both are already there.
2. **Lead Capture → Message & channels.** Type any new message, e.g. *"Just moved to Red Bank 07701, yard's a jungle — spring cleanup then weekly mowing, around $60 a visit. robin@example.com"*, and press *Process with local AI*.
3. Open the lead: see extracted facts with their source, what grounding removed, the score breakdown, the rule-chosen action and the AI draft.
4. **Lead Capture → Import & demo data → Load demo messages**, and **Lead Finder → Run discovery on demo directory**, to fill the dashboard.
5. **AI Evaluation**: the measured accuracy of the pipeline on labeled held-out cases (or run it yourself).

A full walkthrough is in [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md).

<details>
<summary>Manual setup / running tests</summary>

```bash
cd backend
python -m venv .venv && .venv/Scripts/activate          # (source .venv/bin/activate on macOS/Linux)
pip install -r requirements.txt
python -m scripts.manage init-db
python -m scripts.manage create-admin --email admin@example.com   # password from ADMIN_PASSWORD or prompt
ollama pull qwen2.5:7b && ollama pull nomic-embed-text
python -m scripts.manage build-index
uvicorn app.main:app --host 127.0.0.1 --port 8000

cd ../frontend && npm ci && npm run dev                 # http://127.0.0.1:3000

# Tests
cd backend && pytest                                    # fast suite, AI mocked (91 tests)
pytest tests/live -m live                               # real Ollama model (12 tests)
python -m scripts.manage evaluate                       # labeled evaluation, writes reports/
cd ../frontend && npx playwright test                   # E2E against the running stack (uses installed Chrome)
```
</details>

Regenerating the synthetic data (fixed seed 42): `python scripts/generate_synthetic_data.py`, `python scripts/build_eval_datasets.py`.

---

## 3. Where AI is used and where plain code is used

| Plain code (deterministic, tested) | Local AI (Ollama, `qwen2.5:7b`) |
|---|---|
| Lead score, priority, qualification status | Reading free text into structured fields |
| Service-area check: any New Jersey ZIP (07001–08989) is served; other states are told we only operate in New Jersey; unknown ≠ out of area | Classifying intent (quote request, existing customer, spam…) |
| Next-action choice | Writing the follow-up draft (human sends it, or not) |
| Grounding: removing AI facts not present in the source text | Assistant replies, grounded in retrieved company docs |
| Regex extraction of email / phone; when a chat becomes a lead; reading the visit day/time and booking it | Judging a directory business's lawn-care fit |
| Duplicate detection, validation, auth, rate limits, audit | Embeddings for knowledge retrieval (`nomic-embed-text`) |

The model's output must match a strict JSON schema (`extra="forbid"`). Invalid output is retried at most twice and is otherwise marked **failed**. The app never fabricates a fallback answer. If Ollama is off, leads stay safely queued and the UI says so.

---

## 4. What I would do next with more time

I compared the prototype with what a mature AI lead system for a home-services business does. The full comparison, marked Have / Partial / Missing, is in [docs/NEXT_STEPS.md](docs/NEXT_STEPS.md). In order:

1. **Real channels and instant staff alerts.** SMS and a website widget feeding the existing intake API (simulated today), plus a text to the team when a hot lead arrives. Speed to lead wins lawn-care jobs.
2. **Calendar sync and confirmation texts.** Booked visits go on the real crew calendar, with a confirmation and a reminder. Today the confirmation is on screen only.
3. **Better intent accuracy, measured honestly.** Intent is 71% strict on 42 cases. Next: have a person review the labels, which were written with the AI assistant, add consented real messages, run the evaluation on every change, and send low-confidence cases to a person.
4. **Live takeover.** Staff reply inside a flagged chat. Today "Contact a specialist" only flags it.
5. **Learning from outcomes.** Record won and lost jobs and tune the score weights from them.
6. **CRM sync and production hardening.** Jobber or HubSpot sync, PostgreSQL with encryption at rest, a persistent job queue and HTTPS.
7. **Stronger security and finer role-based access.** Staff sign in with Google (or Microsoft) through OAuth/SSO, with two-factor authentication. More roles than today's admin and reviewer (for example owner, office manager, crew lead and read-only), each seeing only the leads and actions it needs, managed from a user screen. Also: password reset, account lockout, token revocation, a Content-Security-Policy, CAPTCHA and phone or email verification before a booking holds a slot, shared rate limits (Redis), and an outside security review. Today's controls and gaps are listed in [docs/SECURITY.md](docs/SECURITY.md).
8. **More testing.** Run every test automatically on each change (CI). Add a person-reviewed and larger evaluation set (including Spanish and new injection attacks), permission tests that check every route for every role, an automated security scan (for example OWASP ZAP), load tests on the chat and the worker, and accessibility checks.

---

## How AI tools were used to build this

- **Claude Code (Anthropic), the AI coding assistant**, was used throughout under my existing access: to plan the architecture, write most of the backend, frontend, tests and docs, run the tests and evaluations, and drive a browser to check the UI. I set the scope, constraints and requirements. Every verification step recorded in these docs (test runs, evaluations, browser checks) was performed by Claude Code and is labeled as such. Details and limits: [docs/AI_USAGE.md](docs/AI_USAGE.md).
- **Ollama + Qwen 2.5 (7B, 3B) and nomic-embed-text** are the runtime AI inside the product. They are free, local and open-weight. No paid AI API is used anywhere.

### An AI mistake, and how it was caught

**The model was guessing because it never saw the schema.** In the first live test, *"Weekly mowing please, Paramus."* came back as service **"mulching"**, with no city. The code had passed the JSON schema to Ollama's `format` option, assuming the model "knew" the fields. In fact `format` only constrains decoding: the model sees the shape, not the meaning, so it filled valid-looking JSON with guesses. It was caught two ways: by manually inspecting the first live run, and by the grounding check, which logged *evidence quote "mulching" not found in source text*. The fix was to put a field guide generated from the schema into every system prompt, and add live tests that would fail if it regressed. Full write-up with evidence: [docs/AI_FAILURES.md](docs/AI_FAILURES.md) (F-01, plus the coding-assistant mistakes caught later by evaluation and browser testing).

A later one I caught myself while testing the chat: the assistant replied *"I've booked your lawn mowing service for December 12th"* when nothing was booked, because the ZIP I typed had only 4 digits. A prompt rule already forbade this. The fix was in code: only code can book, and any booking claim with no real appointment behind it is replaced with what is still missing (F-09).

---

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [AI agents](docs/AI_AGENTS.md) · [AI usage](docs/AI_USAGE.md) · [AI failures](docs/AI_FAILURES.md) · [Security](docs/SECURITY.md) · [Evaluation](docs/EVALUATION.md) · [Test results](docs/TEST_RESULTS.md) · [Demo guide](docs/DEMO_GUIDE.md) · [Requirements traceability](docs/REQUIREMENTS_TRACEABILITY.md) · [Next steps](docs/NEXT_STEPS.md)

## Project layout

```
backend/            FastAPI app (agents, scoring, RAG, security, API), tests, management CLI
frontend/           Next.js 16 + TypeScript + Tailwind + shadcn/ui + Recharts dashboard, Playwright E2E
knowledge_base/     Synthetic company documents used for retrieval
sample_data/        Synthetic demo / dev / import datasets (seed 42)
evaluation_data/    Labeled held-out evaluation cases (never used in prompts or demos)
reports/            Raw JSON output of every evaluation run cited in the docs
scripts/            setup / start scripts and data generators
docs/               Design, security, evaluation and test documentation
```
