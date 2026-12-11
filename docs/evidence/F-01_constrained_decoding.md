# Evidence: runtime LLM failure F-01 (constrained decoding without schema in prompt)

Date: 2026-12-10 (first live smoke test, before the fix)
Model: qwen2.5:7b via Ollama 0.40.21, temperature 0, prompt extract-v1 (pre-fix)
Input (synthetic): "Weekly mowing please, Paramus."

Validated model output (abridged, sanitized - synthetic input, no personal data):
{
 "requested_service": "Weekly mowing please",
 "service_category": "mulching",      <-- wrong: customer asked for mowing
 "city": null,                         <-- missed "Paramus"
 "frequency": "weekly",
 "evidence": [ {"field": "service_category", "quote": "mulching"} ]   <-- quote not in message
}

Same run, input: "Hi, I manage 15 properties in New Jersey and need someone to maintain the lawns every two weeks..."
Output: service_category "unknown", state null, property_count null, frequency null  (all explicitly stated)

Pipeline effect: "Weekly mowing please, Paramus." was scored with service "mulching";
the property-manager lead scored 0 / cold.

Detected by: manual inspection of the first live smoke test (Claude Code), plus the deterministic
grounding check, which had already logged: evidence quote "mulching" not found in source text.
