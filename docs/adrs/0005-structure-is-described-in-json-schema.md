---
uql: 0.4.0
sha256: 117675ffd293a12bd03ef62348c56c49857eda2f30637748cd70df8e1b130382
references:
  - Definitions: ../../rules/Definitions.yaml
  - JSON Schema: https://json-schema.org/draft/2020-12/schema
  - Repository: ../../schemas/repository/repository.schema.json
---

# ADR 0005: [Structure] Described in [JSON Schema]

## Date

2026-10-02

## Context

A [Contract] sits above both sides of a [Perimeter]. A [Structure] described in a repository-invented format prevents [Automation] from validating the [Contract]. [JSON Schema] is a [Published convention] that validates, documents, and generates code from one definition.

## Decision

[JSON Schema] describes every [Structure] in the [Repository], including directory layouts and documents.

## Glossary

### Structure

The shape of a data payload, document, or directory layout.

### Contract

The agreed schema governing both sides of a [Perimeter].

[Structure]: #structure
[JSON Schema]: https://json-schema.org/draft/2020-12/schema
[Contract]: #contract
[Perimeter]: ../../rules/Definitions.yaml#perimeter
[Automation]: ../../rules/Definitions.yaml#automation
[Published convention]: ../../rules/Definitions.yaml#published-convention
[Repository]: ../../schemas/repository/repository.schema.json
