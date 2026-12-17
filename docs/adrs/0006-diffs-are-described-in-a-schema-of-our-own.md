---
uql: 0.4.0
sha256: 5104b994d1102e2f0e4751d84e26795a0fc381bc90606db5af00890652a15dd0
references:
  - Definitions: ../../rules/Definitions.yaml
  - Surface: ../../tools/pr-review/schemas/domain.openapi.json
  - Probe: ../../tools/pr-review/schemas/probes-file.schema.json
  - JSON Schema: https://json-schema.org/draft/2020-12/schema
---

# ADR 0006: [Surface] Described in a Repository [JSON Schema]

## Date

2026-10-05

## Context

A review gives each [Probe] the lines a pull request adds and removes, including the text of removed lines, as structured data. No [Published convention] describes both sides with line numbers and line text in [JSON Schema]:

- Patch-string formats embed line numbers and removed text inside an opaque string.
- Range-only formats omit line text.
- One-sided diagnostic formats omit removed lines.
- Parser libraries export [Type system] types without [JSON Schema].

## Decision

A repository-owned [JSON Schema] describes the diff [Surface] rather than reusing an incomplete [External dependency] format.

[Surface]: ../../tools/pr-review/schemas/domain.openapi.json
[JSON Schema]: https://json-schema.org/draft/2020-12/schema
[Probe]: ../../tools/pr-review/schemas/probes-file.schema.json
[Published convention]: ../../rules/Definitions.yaml#published-convention
[Type system]: ../../rules/Definitions.yaml#type-system
[External dependency]: ../../rules/Definitions.yaml#external-dependency
