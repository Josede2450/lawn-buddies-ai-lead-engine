# Lead Qualification Criteria

> **SYNTHETIC DEMONSTRATION CONTENT.** Every fact in this document is an assumption made for the Lawn Buddies AI Lead Engine prototype. It is not verified Lawn Buddies information or policy.

## Purpose
These are proposed demonstration rules for sorting leads. Final numerical scores are always computed by deterministic code, not by the AI.

## Inbound leads (customer messages)
- Supported service requested (25 points), verified service-area match (20), explicit purchase intent (20), urgency (10), recurring service (10), contact completeness (10), budget stated (5).
- Hot: 75 to 100. Warm: 45 to 74. Cold: 0 to 44.
- Spam, unsupported services and out-of-area requests are excluded from Hot regardless of points.
- Missing information is unknown, not negative. An unknown location is not an unsupported location.

## Outbound prospects (directory records)
- Relevant property characteristics (30), service match (25), recurring potential (20), service-area match (15), information completeness (10).
- This is a suitability score. It does not mean the business wants to buy anything.

## Human review
Messages that are ambiguous, contradictory, sensitive, or that try to give instructions to the AI are sent to a person.