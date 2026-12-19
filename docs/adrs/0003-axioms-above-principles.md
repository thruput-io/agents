---
uql: 0.4.0
sha256: e757678b1b26e1af4766076a30eb3c7ba1f73e01d08ddcced50e60554a158ed7
references:
  - Definitions: ../../rules/Definitions.yaml
  - Axiom: ../../schemas/governance/axioms.schema.json
  - Principle: ../../schemas/governance/principles.schema.json
  - Rule: ../../schemas/governance/rules.schema.json
  - ADR 0001: ./0001-separating-principles-rules-and-standards.md
  - ADR 0002: ./0002-schema-validated-yaml-governance-documents.md
---

# ADR 0003: [Axioms][Axiom] Above [Principles][Principle]

## Date

2026-09-18

## Context

[ADR 0001] establishes three governance tiers. Several [Principles][Principle] share unstated premises, and conflicting [Principles][Principle] lack a higher tier to settle the conflict.

## Decision

The repository adds [Axiom] above [Principle] as tier 0.

An [Axiom] states a premise accepted without argument. [Principles][Principle] derive from [Axioms][Axiom]. An [Axiom] carries no [Marker], and code changes cite a [Rule] or [Principle] rather than an [Axiom].

`axioms.yaml` stores [Axioms][Axiom] and validates against [Axiom] schema per [ADR 0002]. Every [Principle] names the [Axiom] it interprets in `interprets`.

The initial [Axioms][Axiom] are **Single Source of Truth**, **Shift Left**, and **Simplicity**.

[Axiom]: ../../schemas/governance/axioms.schema.json
[Principle]: ../../schemas/governance/principles.schema.json
[ADR 0001]: ./0001-separating-principles-rules-and-standards.md
[Marker]: ../../rules/Definitions.yaml#marker
[Rule]: ../../schemas/governance/rules.schema.json
[ADR 0002]: ./0002-schema-validated-yaml-governance-documents.md
