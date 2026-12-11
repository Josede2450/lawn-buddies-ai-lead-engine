# What a production AI lead engine would add

To decide what to build next, I compared this prototype with what a mature AI lead system for a home-services business is expected to do. **Have** means it works in the prototype, **Partial** means a simpler or simulated version exists, and **Missing** means it isn't built.

## Capturing leads

| Capability | Status | In this prototype |
|---|---|---|
| Website chat that answers on its own and captures the lead | Have | Public assistant, lead created automatically, no submit step |
| Real channels: SMS, email, Facebook/Instagram DMs, Google Business messages | Partial | Simulated input forms; the same intake API would receive real webhooks |
| Phone calls: AI answering, or a text sent back after a missed call | Missing | Many lawn-care leads call, so this matters |
| Embeddable widget for the company's existing website | Missing | The assistant is a standalone page |
| Photos of the yard read by a vision model | Missing | The paperclip only reads text, CSV and JSON files |
| Voice input | Partial | Browser dictation; in Chrome the audio is processed by Google, not locally |
| Languages other than English | Partial | One Portuguese evaluation case passes; Spanish isn't explicitly handled or tested |

## Understanding the customer

| Capability | Status | In this prototype |
|---|---|---|
| Structured facts with no made-up values | Have | Grounding removes any value not in the customer's words: 0% invented fields after grounding in evaluation |
| Intent classification good enough to automate on | Partial | 71% strict, 86% lenient on 42 cases with `qwen2.5:7b`. A production system would aim for 90% or more on real data |
| Sending low-confidence cases to a person | Missing | The model returns no confidence score, so every case is treated the same |
| Evaluation labels checked by people, re-run on every change | Partial | 57 cases written with the AI assistant and not yet human-reviewed; evaluation is run by hand, not in CI |
| Address validation and distance from the depot | Missing | Any ZIP from 07001 to 08989 counts as New Jersey, including unused ones; no street address or drive-time check |

## Quoting and booking

| Capability | Status | In this prototype |
|---|---|---|
| Booking a visit inside the chat | Have | Day and time read by code, office hours and double-booking checks, rescheduling |
| Instant price estimate from property size (parcel or satellite data) | Missing | The assistant never quotes prices, by design |
| Real calendar and crew routing (capacity, travel time, weather) | Partial | Its own slot table, one visit per slot |
| Confirmation and reminder texts or emails | Missing | Confirmation is shown on screen only |
| Deposits or payments | Missing | |

## Following up

| Capability | Status | In this prototype |
|---|---|---|
| Next best action chosen by rules | Have | Plain code, shown on the lead page |
| Follow-up messages sent automatically, with consent and opt-out | Missing | AI drafts are never sent, on purpose; real sending needs consent rules (TCPA) |
| A person taking over the live chat | Partial | "Contact a specialist" flags the chat; staff can't reply inside it |
| Instant alert to staff when a hot lead arrives (text, Slack, push) | Missing | The bell links to the activity log |
| Recognizing a returning customer | Partial | Duplicate detection in the database; chat history is kept per browser only |

## Scoring and learning

| Capability | Status | In this prototype |
|---|---|---|
| Explainable score and priority | Have | Every point is itemized on the lead page; weights editable in Settings |
| Scores that learn from won and lost jobs | Missing | Weights are set by hand; there is no outcome tracking yet |
| Conversion analytics: speed to lead, source ROI, funnel | Partial | Counts by source, service and day only |

## Running it for real

| Capability | Status | In this prototype |
|---|---|---|
| CRM and job software sync (for example Jobber or HubSpot) | Missing | CSV export only |
| Production database and job queue | Partial | SQLite and an in-process worker |
| Monitoring and alerts for AI calls | Partial | Every AI run is logged with status, attempts and latency; no alerting |
| Team accounts and sign-in | Partial | Argon2 passwords, two roles (admin, reviewer), CSRF protection, rate limits, audit log; users are created from the command line, with no user management screen, Google/SSO sign-in or two-factor authentication |
| Automated testing pipeline | Partial | 91 backend tests, live AI tests, Playwright E2E and a labeled evaluation, all run by hand; no CI, load tests or security scan |
| Encryption at rest, data retention, privacy requests | Missing | |
| Hosting the model | Missing | Needs a GPU server, or a hosted open-weight model, to serve real traffic |

## What I would build first

1. **Real channels and instant staff alerts.** Connect SMS and a website widget to the existing intake API, and text the team when a hot lead arrives. Responding fast is what wins lawn-care jobs.
2. **Calendar sync and confirmation texts.** Put booked visits on the real crew calendar and send a confirmation and a reminder.
3. **Better intent accuracy, measured honestly.** Have a person review the labels, add real anonymized messages with consent, run the evaluation on every change, and send low-confidence cases to a person.
4. **Live takeover.** Let staff reply inside a customer's chat when it's flagged.
5. **Learning from outcomes.** Record won and lost jobs, then tune the score weights from that data.
6. **CRM sync and production hardening.** PostgreSQL, a persistent job queue, HTTPS and encryption at rest.
7. **Stronger security and finer role-based access.** Google (or Microsoft) sign-in through OAuth/SSO with two-factor authentication; more roles than admin and reviewer (owner, office manager, crew lead, read-only), each limited to the leads and actions it needs, with a user management screen; password reset, account lockout, token revocation, a Content-Security-Policy, CAPTCHA and contact verification before a booking holds a slot, Redis-backed rate limits, and an outside security review. See [SECURITY.md](SECURITY.md) for today's controls and known gaps.
8. **More testing.** Continuous integration that runs every test on each change; a larger, person-reviewed evaluation set with Spanish and new injection attacks; permission tests covering every route for every role; an automated security scan (for example OWASP ZAP); load tests on the chat and the worker; and accessibility checks.
