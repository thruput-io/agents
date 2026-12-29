---
uql: 0.4.0
sha256: 88c9db34adc0d11ea6e85daa176f4133f54fa8ab57e9c3360c39ddb6d52cd7b9
references:
  - Definitions: ../../rules/Definitions.yaml
  - JSON Schema: https://json-schema.org/draft/2020-12/schema
  - Taxonomy: ../../schemas/governance/taxonomy.schema.json
---

# ADR 0004: [JSON Schema] and [Taxonomy] Published to the Web

## Date

2026-09-29

## Context

[JSON Schema] identifiers, anchors, and references require a published URI to resolve. Publishing enables every [External system] outside this repository to consume the [JSON Schema] files and [Taxonomy].

## Decision

The repository publishes its [JSON Schema] files and [Taxonomy] to the web.

[JSON Schema]: https://json-schema.org/draft/2020-12/schema
[Taxonomy]: ../../schemas/governance/taxonomy.schema.json
[External system]: ../../rules/Definitions.yaml#external-system
