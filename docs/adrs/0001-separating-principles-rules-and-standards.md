---
uql: 0.4.0
sha256: 1986a0f4dae6cd1efbd0d336d54e9412884ce91e22458b97e3b52e8e55d430f5
references:
  - Definitions: ../../rules/Definitions.yaml
  - Principle: ../../schemas/governance/principles.schema.json
  - Rule: ../../schemas/governance/rules.schema.json
  - Standard: ../../schemas/governance/standards.schema.json
---

# ADR 0001: Separating [Principles][Principle], [Rules][Rule], and [Standards][Standard]

## Date

2026-09-16

## Context

A combined governance document mixes [Principle] reasoning, [Rule] invariants, and technology-specific [Standard] details. Mixing [Tiers][Tier] conflates [Marker] mandates with non-enforceable guidance and couples invariants to a single technology stack.

## Decision

The repository separates engineering guidance into three ordered [Tiers][Tier]:

1. [Principle] defines [Quality] values and trade-off models without [Marker] words.
2. [Rule] declares language-agnostic invariants with [Marker] words (`MUST`, `MUST NOT`, `SHOULD`, `SHOULD NOT`, `MAY`).
3. [Standard] binds [Rules][Rule] to one technology ecosystem.

[Principle] governs [Rule], and [Rule] governs [Standard].

## Glossary

### Tier

A governance abstraction layer in the engineering guidance hierarchy.

Forms: Tiers

[Principle]: ../../schemas/governance/principles.schema.json
[Rule]: ../../schemas/governance/rules.schema.json
[Standard]: ../../schemas/governance/standards.schema.json
[Tier]: #tier
[Marker]: ../../rules/Definitions.yaml#marker
[Quality]: ../../rules/Definitions.yaml#quality
