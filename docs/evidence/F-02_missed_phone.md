# Evidence: runtime LLM failure F-02 (contact detail omitted despite being quoted)

Date: 2026-12-10, live test `tests/live/test_live_ollama.py::test_unseen_message_with_contact_details`
Model: qwen2.5:7b, prompt extract-v2, temperature 0
Input (synthetic, written fresh for the test):
  "Morning! Elodie Brightwater here. Could you do a fall leaf cleanup at my place in Matawan 07747? Text 732-555-0123."

Model output (abridged):
  phone: null                                   <-- missed, although...
  evidence: [{"field": "phone", "quote": "Text 732-555-0123"}, {"field": "state", "quote": "07747"}, ...]
  state: "NJ"                                   <-- inferred from the ZIP; prompt forbids inference

pytest output:
  FAILED tests/live/test_live_ollama.py::test_unseen_message_with_contact_details
  AssertionError: assert ('07747' == '07747' ... and '555' in ((None or '')))
  ======================== 1 failed, 10 passed in 20.77s ========================

Observations:
- The state inference was already neutralized by the grounding check (state "NJ" not written in text -> removed).
- The missing phone would have cost the lead contact-completeness points and triggered a
  "request missing contact" action even though the customer gave a number.
