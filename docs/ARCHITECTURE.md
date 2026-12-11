# Architecture

## Overview

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js: public AI assistant at /<br/>+ staff dashboard]
  end
  subgraph "Next.js server :3000 (localhost)"
    RW[/api/* rewrite proxy/]
  end
  subgraph "FastAPI :8000 (localhost)"
    API[REST API<br/>auth · validation · rate limits]
    INT[Intake: persist first]
    Q[(In-process queue<br/>+ worker thread)]
    PIPE[Pipeline orchestrator]
    AG[5 agents]
    GR[Grounding + regex contacts]
    SC[Scoring · qualification ·<br/>service area · actions · dedupe]
    RAG[RAG store<br/>numpy cosine]
    DB[(SQLite WAL<br/>backend/data)]
  end
  OL[Ollama :11434<br/>qwen2.5:7b · nomic-embed-text]

  UI --> RW --> API --> INT --> DB
  INT --> Q --> PIPE
  PIPE --> AG --> OL
  PIPE --> GR --> SC --> DB
  AG --> RAG --> OL
  RAG --> DB
```

The browser only ever talks to Next.js. `/api/*` is rewritten to FastAPI on `127.0.0.1:8000`, so requests are same-origin and the backend's `HttpOnly; SameSite=Strict` session cookie works without exposing the API to other origins. All three servers bind to localhost.

## Lead lifecycle (inbound)

1. **Intake** (`app/services/intake.py`): input is validated, control characters and zero-width characters are stripped, lengths are bounded, and the lead is **saved immediately** with `processing_status=queued`. Nothing is lost if the AI is down.
2. **Queue** (`app/services/worker.py`): one background thread processes leads in order. On startup, leads left `processing` by a crash are re-queued.
3. **Extraction agent**: the message is wrapped in `<customer_message>` delimiters (delimiter-like text inside is neutralized). The model returns JSON constrained by the Pydantic schema via Ollama `format`, and the same schema is described in the system prompt. The output is re-validated with `extra="forbid"`. On a validation error the model is retried with the error, at most twice.
4. **Grounding** (`app/services/grounding.py`): each extracted fact must be supported by the source text. Email/phone/ZIP/budget are checked by normalized substring; names and cities fuzzily; state only if written explicitly; numbers including number words. Unsupported values are set to `null` and recorded in `grounding_corrections`. Evidence quotes not found in the text are dropped.
5. **Pattern contacts**: regex email and phone fill fields the model left empty (provenance `pattern_extracted`).
6. **Classification agent**: one of 10 intents plus a short explanation and confidence.
7. **Deterministic decision** (`app/scoring/`):
   - prompt-injection detection (regex) runs on the raw text;
   - qualification: spam → injection (`needs_review`, no priority) → existing customer → unsupported service → out of area → review reasons → qualified;
   - weighted score per criterion with a stored explanation for each (`ScoringBreakdown`), rule version hash;
   - priority from thresholds (Hot ≥ 75, Warm 45–74, Cold < 45);
   - next action from rules (`app/scoring/actions.py`).
8. **Duplicate detection**: same email, same phone, same business + ZIP (outbound), or near-identical text (inbound only). Duplicates are linked, never dropped.
9. **Follow-up agent** (only for draftable actions): retrieves 4 knowledge chunks and writes a draft. Only IDs of chunks that were actually retrieved are kept as sources. The draft is shown as "AI draft · not sent".
10. Every agent call stores an `AIProcessingRun` (agent, model, prompt version, attempts, duration, validation result, error). Raw prompts and model reasoning are not stored.

Outbound prospects follow the same path with the **Discovery agent** and the outbound scoring profile (suitability, not interest).

## Why these choices

| Decision | Reason | Trade-off |
|---|---|---|
| Ollama + Qwen 2.5 7B | Free, local, good JSON adherence, runs 100% on a 16 GB GPU at ~80 tok/s | Weaker than frontier models on subtle intent; 3B fallback is noticeably worse |
| Plain Python orchestration (no LangGraph/agent framework) | The flow is a fixed pipeline; explicit code is easier to test and explain | No built-in tracing UI (runs are logged in the DB instead) |
| Schema-constrained output + re-validation | Two layers: decoding can't produce invalid JSON, and Pydantic catches semantic violations | Constrained decoding can hide model confusion (see F-01) |
| Grounding in code | Hallucinated contact data is the most damaging error for a sales team | Text-matching rules can, in principle, drop a correct value the model normalized heavily (enum fields like frequency are not text-matched for this reason); grounding also cannot catch a wrong value that does appear in the text (e.g. a ZIP returned as the city, now blocked by a specific rule) |
| SQLite (WAL, foreign keys) | Zero setup and reproducible on any machine | Single writer; not encrypted at rest. PostgreSQL is a config change (`DATABASE_URL`) plus a driver |
| Embeddings in SQLite + numpy cosine instead of ChromaDB | 41 chunks don't need a vector DB; one fewer dependency and process | Linear scan; fine below ~100k chunks |
| In-process worker thread | No Redis/Celery to install | Queue is lost on hard kill (leads are re-queued from DB status on restart) |
| Next.js client-rendered staff pages behind an auth check | Simple session model, all data from the API | No server-side rendering of data; navigations show a loading state |

## Code map

```
backend/app/
  agents/        llm.py (Ollama client), base.py (run_structured, retries, security rules),
                 extraction · classification · discovery · conversation · followup
  api/           auth, capture (public + staff), leads, discovery, dashboard, operations
                 (health, AI status/runs, knowledge, conversations, audit), settings_routes (+ evaluation)
  core/          config (env), database (SQLite, permissions), business (demo services/area/weights)
  evaluation/    runner.py: real pipeline on an in-memory DB, metrics, report JSON
  models/        SQLAlchemy models
  rag/           store.py: chunking, embedding, search, keyword fallback
  schemas/       strict Pydantic agent output schemas
  scoring/       engine (scores, qualification, priority), actions, service_area
  security/      passwords (Argon2), tokens (JWT), deps (auth/CSRF/roles), rate_limit, sanitize
  services/      intake, pipeline, worker, grounding, dedupe, chat, scheduling, files (import/export), audit, app_config
frontend/
  app/(app)/     dashboard, finder, capture, leads, leads/[id], conversations, ai, knowledge,
                 evaluation, activity, settings
  app/page.tsx (public AI assistant), app/login, app/chat (redirects to /)
  components/assistant  assistant layout, message views, illustrations
  components/app shared UI (shell, bits, charts, lead result)
  e2e/           Playwright: live lead flow, responsive checks
```

## Data model (main tables)

- `leads`: one row per inbound lead or outbound prospect: original text, raw payload, extracted fields, `field_sources` (provenance per field), AI outputs (`ai_extraction`, `ai_classification`, `ai_discovery`), `grounding_corrections`, qualification, score, priority, action, draft and sources, pipeline status, `manual_overrides`, duplicate link, `is_synthetic`.
- `scoring_breakdowns`: criterion, points, max, explanation, rule version, profile.
- `ai_processing_runs`: metadata of every agent call.
- `conversations`: assistant transcripts and captured fields; linked to a lead automatically once there is a need or a contact. Status: active / complete / human_requested.
- `appointments`: visits booked from a chat (local date/time, service, location, contact, status booked / completed / cancelled), linked to the lead and conversation.
- `knowledge_documents`, `knowledge_chunks`: RAG documents and float32 embeddings.
- `evaluation_runs`: stored metrics and failed cases of each evaluation.
- `audit_logs`: who did what, with personal data keys stripped from metadata.
- `users`, `app_settings`: accounts (Argon2 hashes) and Settings overrides (weights, services, area, model).

## Deployment notes

This is a local prototype. For a hosted pilot: PostgreSQL with encryption at rest, HTTPS with `COOKIE_SECURE=true`, a real job queue, Redis rate limiting, secrets in a manager, and the Ollama host on a private network. Docker Compose was considered and skipped: GPU-accelerated Ollama inside Docker on Windows/AMD is not practical, and the native setup scripts reproduce the environment with less friction.
