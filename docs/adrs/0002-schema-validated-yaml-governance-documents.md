---
uql: 0.4.0
sha256: 616b36d821237dbc43642d23791ec782ffa8437c7449c1b8ba48b2a7791264a5
references:
  - Definitions: ../../rules/Definitions.yaml
  - Taxonomy: ../../schemas/governance/taxonomy.schema.json
  - JSON Schema: https://json-schema.org/draft/2020-12/schema
---

# ADR 0002: [Taxonomy] Declared as [JSON Schema]

## Date

2026-09-26

## Context

Unstructured prose instructions cause terminology conflicts across [AI agents][AI agent] and provide no machine-readable overview.

## Decision

[JSON Schema] declares the governance [Taxonomy]. [Automation] validates governance documents and generates overviews and HTML from the schema.

Governance places invariants into levels 1 through 5. Level 6 lives in [Static code analysis] and repository tooling.

[Taxonomy]: ../../schemas/governance/taxonomy.schema.json
[JSON Schema]: https://json-schema.org/draft/2020-12/schema
[AI agent]: ../../rules/Definitions.yaml#ai-agent
[Automation]: ../../rules/Definitions.yaml#automation
[Static code analysis]: ../../rules/Definitions.yaml#static-code-analysis
