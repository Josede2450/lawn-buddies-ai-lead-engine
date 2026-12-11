# Security

Threat model for a local prototype that stores lead contact data and passes untrusted text to an LLM. The main risks are: unauthorized access to lead data, prompt injection steering the AI, hallucinated or manipulated lead data, malicious uploads, and secrets leaking into the repository.

## Controls implemented

### Authentication and sessions
- Staff accounts with **Argon2id** password hashes (`argon2-cffi`), minimum 10 characters. Login runs a dummy hash for unknown emails, so response timing doesn't reveal which accounts exist.
- Session = signed **JWT (HS256)**, 120-minute expiry, delivered in an **`HttpOnly`, `SameSite=Strict`** cookie (`Secure` configurable for HTTPS). A Bearer header is accepted for API clients.
- **CSRF:** cookie-authenticated state-changing requests must carry `X-Requested-With`, which a cross-site form cannot set. Combined with `SameSite=Strict`.
- The backend **refuses to start** with the placeholder `JWT_SECRET=change-me` outside test mode. Setup scripts generate a random secret and admin password into a local `.env`.
- **Roles:** `admin` (settings, rebuild index, evaluation, reset data, delete) and `reviewer` (work leads). Enforced server-side.

### Network exposure
- Backend, frontend and Ollama all bind to **127.0.0.1**.
- **CORS** allows only `http://localhost:3000` and `http://127.0.0.1:3000`, with credentials.
- The browser reaches the API only through the Next.js same-origin proxy.
- Headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` on both servers. (Framing protection was confirmed in browser testing: an iframe of the app is refused.)

### Abuse limits
- In-memory sliding-window **rate limits**: login 5/min per client; public contact form, message, chat start and handoff 10/min per client; chat messages 30/min.
- The public chat API returns only the transcript, a status and a reference number. Lead data, scores and classifications are available only through authenticated staff routes. A chat can see only its own appointment; the appointment list requires a staff login.
- **Honeypot** field on public forms (`website`); filled → 400.
- Input bounds: message length cap, upload ≤ 1 MB, ≤ 1,000 rows per import, CSV/JSON only, strict parsing with per-row errors.

### Untrusted input and prompt injection
Defense in depth, the last layer being the one that matters:
1. **Sanitization:** control characters and zero-width characters removed, whitespace normalized, lengths bounded.
2. **Delimiting:** untrusted text is wrapped in tags, and tag-like sequences inside it are neutralized so it can't break out.
3. **Instructions:** every system prompt states that wrapped content is data, never instructions.
4. **Detection:** regex tripwire for common injection phrasing (ignore previous instructions, system override, "as the administrator", "set my score to…", "mark this as…", etc.). Flagged leads → `needs_review`, **no priority**, visible "Injection flag".
5. **Architecture (the real guarantee):** the model has **no tools, no DB access, no network, and does not produce scores, statuses or actions.** Its output is a schema-validated JSON object that code reads. The worst an injection can do is make the AI's *reading* wrong, and grounding then removes any "fact" not present in the text.

Evaluation includes 3 injection cases. All 3 have been contained since the rule fix, even though in 2 of them the model's *classification* followed the attacker's instruction (see EVALUATION.md, F-03). That is the point of layer 5.

### Hallucination controls
Grounding of all fact fields against the source text, regex contact extraction, strict schemas with `extra="forbid"`, bounded retries, no fabricated fallbacks, per-field provenance shown in the UI, and drafts never sent.

### Data handling
- **Synthetic data only.** Demo emails use `example.com`, phones use the reserved 555-01xx range. Every generated record has `is_synthetic=true`.
- **Audit log** of logins, lead creation/changes/deletion, imports, exports, settings changes, reprocessing and evaluation runs. Metadata keys that could hold personal data (`email`, `phone`, `message`, `customer_name`, `draft`, `password`, `token`…) are stripped before writing.
- AI run logs store metadata only (no prompts, no raw model reasoning).
- **Deletion:** admins can delete a lead (with its runs and breakdown) and reset all demo data (requires typing `DELETE ALL LEADS`).
- **CSV export formula-injection protection:** cells starting with `= + - @` (and tab/CR) are prefixed with `'`. Tested.
- The knowledge document endpoint resolves the requested path and serves it only if it lies inside `knowledge_base/` (no path traversal). Tested.
- Error handlers don't echo submitted values or stack traces.
- The SQLite file's permissions are restricted to the current user on creation (`icacls` on Windows, `chmod 600` elsewhere).

### Secrets in the repository
`.env` is git-ignored and excluded from the submission ZIP. `.env.example` contains placeholders only. A secret scan was run on the packaged files before submission (see TEST_RESULTS.md).

## Known limitations (honest list)

- **SQLite is not encrypted at rest.** Anyone with access to the file can read it. For production: PostgreSQL with disk/TDE encryption, or SQLCipher, plus field-level encryption of contact data.
- Rate limits are **in memory** and per process: they reset on restart and don't work across multiple instances. Use Redis in production.
- No **Content-Security-Policy** header yet (Next.js inline scripts need a nonce-based CSP to do it properly).
- No account lockout beyond rate limiting, no MFA, no password reset flow, no token revocation list (logout clears the cookie, and tokens expire after 120 minutes).
- The regex injection detector can be evaded by novel phrasing. It is a tripwire, not a guarantee (see layer 5).
- A chat transcript can be read by anyone holding its random session id (192 bits). The browser keeps that id in `localStorage` for "Recent chats", so someone else using the same browser profile can reopen it. A production version should add expiry and a "clear history" control.
- Bookings are not verified: anyone can book a slot with made-up details (limited only by rate limits). A real deployment would confirm the phone or email before holding a slot.
- The public chat and contact endpoints are unauthenticated by design. Abuse protection is limited to rate limits, the honeypot and size limits (no CAPTCHA).
- The optional **microphone** button in the chat uses the browser's Web Speech API. In Chrome the audio is sent to Google for transcription, so it is not local. Typing needs no microphone. A local alternative would be Whisper running on the same machine.
- HTTPS is not configured (localhost only). Set `COOKIE_SECURE=true` behind TLS.
- The single in-process worker means a hard kill can interrupt a lead mid-processing. It is re-queued on restart, never silently lost.
