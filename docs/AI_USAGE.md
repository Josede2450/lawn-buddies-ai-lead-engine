# How AI was used

There are two separate kinds of AI in this project, and this document keeps them apart.

## A. AI as the development assistant: Claude Code

**Tool:** Claude Code (Anthropic's coding agent, VS Code extension), used under the author's existing access. No additional paid service was purchased.

**What it did:**

- Turned the written project brief and the assignment PDF into an architecture and plan.
- Wrote most of the code: FastAPI backend, agents and prompts, scoring rules, grounding, RAG, security layer, Next.js frontend, tests, synthetic data generators, setup scripts and these docs.
- Ran the tooling on the development machine: installed free dependencies, pulled Ollama models, ran pytest (mocked and live), the evaluation, `next build` / ESLint, and Playwright E2E tests. It also drove a Chrome browser to look at pages and exercise flows.
- Authored the labeled evaluation cases (`evaluation_data/`). **These labels have not yet been independently reviewed by a human.** That is the most important open item for trusting the metrics.

**What the author did:** defined the brief, the constraints (free/local only, synthetic data only, no fabricated results, honest reporting) and the design priorities.

**Verification attribution.** Every test run, evaluation, browser check and clean-install check described in `TEST_RESULTS.md` and `EVALUATION.md` was **performed by Claude Code** in the development session, and is reported with its actual output. None of these docs claims the author personally performed those steps.

**How it was kept honest:**

- The brief explicitly forbade hardcoded AI responses, fabricated metrics and misrepresenting simulated integrations; the code and docs were written against that.
- Evaluation data is separate from demo/dev data and is never used in prompts.
- When a prompt change made results worse (extract-v3), it was reverted, not tuned against the evaluation set until it looked good. Labels were not changed to raise scores.

### Mistakes made by the coding assistant (caught and fixed)

| # | Mistake | How it was caught | Fix |
|---|---|---|---|
| C-1 | Passed the output schema only to Ollama `format` and assumed the model understood the fields (root cause of runtime failure F-01). | First live smoke test returned "mulching" for a mowing request. The grounding check flagged an evidence quote not in the text. | Field guide generated from the schema in every system prompt. Live tests. |
| C-2 | Qualification rules checked "existing customer" before "prompt injection", and injected leads kept a Hot priority. | Evaluation run #1: injection contained in only 1/3 cases. | Injection check moved first. Injection → `needs_review` with no priority. Regression tests. |
| C-3 | Budget grounding accepted "$cheaper" (the word appears in the text). | Evaluation run #1, case EV-035. | Budget must contain a digit. Regression test. |
| C-4 | Proposed a prompt change (extract-v3, "mixed services" rule) that did not fix its target case and broke two others. | Evaluation run #2 vs #1. | Reverted to extract-v2 (run #3). |
| C-5 | Duplicate detection used text similarity for outbound directory records, whose descriptions are templated, so 26 of 50 demo prospects were flagged as duplicates of *different* businesses. | Browser testing (Lead Finder / All Leads showed many "possible duplicate" tags); confirmed with a DB query. | Text similarity is inbound-only. Regression test. |
| C-6 | Timestamps were serialized without a UTC offset (SQLite drops tzinfo), so the browser showed times 5 hours off. | Browser testing: the same evaluation run showed two different times. | Serializer always emits `+00:00`. Regression test. |
| C-7 | A file written through a PowerShell command was double-encoded, so the chatbot greeting showed "â€”" instead of "—". | Noticed in a code search during browser testing. | File repaired. Regression test on the greeting text. |
| C-8 | A ZIP returned as the city by the 3B model passed grounding (the string is in the text). | Evaluation run #4, case EV-037. | City must contain letters. Regression test. |
| C-9 | Several React components synchronized state in effects, and a table header was created during render. | ESLint (React Compiler rules) after the pages were written. | Refactored to derived state, keyed remounts and module-level components. Lint is now clean. |
| C-10 | Pages overflowed horizontally at 390 px because grid items didn't shrink around wide tables. | Playwright responsive check (overflow measured per page). | `min-w-0` on panels and wrapping panel headers. All pages pass at 390/768/1440. |
| C-11 | After adding a show-password button to the sign-in page, the E2E login helper's `getByLabel("Password")` matched two elements, so every staff E2E test failed. | Playwright responsive run (strict-mode violation). | Exact label match. All E2E tests pass again. |
| C-12 | The Windows setup script generated the admin password with `(New-Secret 12).Substring(0, 16)`: 16 base64 characters with `+ / =` stripped, so it was sometimes shorter than 16 and setup crashed. The first clean-copy install passed by luck. | Second clean-copy install of the final ZIP failed with `ArgumentOutOfRangeException`. | Generate 24 bytes (32 characters) before taking 16; checked 300 times. |

Runtime model failures (the product's AI getting things wrong) are in [AI_FAILURES.md](AI_FAILURES.md).

## B. AI inside the product: Ollama

- **Runtime models:** `qwen2.5:7b` (default), `qwen2.5:3b` (fallback) and `nomic-embed-text` (embeddings), all served locally by Ollama 0.40.21. They are free open-weight models; no data leaves the machine. (The optional chat microphone is separate: it uses the browser's speech recognition, which Chrome runs on Google's servers.)
- **No paid AI APIs**, no API keys, nothing that can generate charges.
- Where the product uses AI vs plain code is listed in the README, and in detail in [AI_AGENTS.md](AI_AGENTS.md).
