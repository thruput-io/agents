---
uql: 0.4.0
sha256: 5106896824ebb1cbab7c1a92fb329e2a150850d4ee7ad33f2cb703ed13de9437
references:
  - Definitions: ../../rules/Definitions.yaml
  - Rules: ../../rules/Rules.yaml
  - Principles: ../../rules/Principles.yaml
---

# ADR 0011: Delegate Git Operations to Git

## Date

2026-12-27

## Context

Git solves operations on version control state. Reimplementing those operations in [New code] drifts from Git semantics, adds maintenance liability, and violates [No new code where an external tool serves] and [The best code is no code].

## Decision

[Production code] **MUST NOT** reimplement any operation that Git solves. Every [Component] **MUST** delegate Git operations to the Git CLI or an [External dependency] per [No external service where a dependency serves] and [No new code where an external tool serves].

[New code]: ../../rules/Definitions.yaml#new-code
[No new code where an external tool serves]: ../../rules/Rules.yaml#no-new-code-where-an-external-tool-serves
[The best code is no code]: ../../rules/Principles.yaml#the-best-code-is-no-code
[Production code]: ../../rules/Definitions.yaml#production-code
[Component]: ../../rules/Definitions.yaml#component
[External dependency]: ../../rules/Definitions.yaml#external-dependency
[No external service where a dependency serves]: ../../rules/Rules.yaml#no-external-service-where-a-dependency-serves
