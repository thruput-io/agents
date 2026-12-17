---
uql: 0.4.0
sha256: cdfeffa4a9608105faa314a3bc56fcb15a2611e8b65583fa62dce7b2fe303200
references:
  - Definitions: ../../rules/Definitions.yaml
  - Main Controller: ../../tools/pr-review/schemas/review-tool.openapi.json
  - Probe Controller: ../../tools/pr-review/schemas/review-tool-probe.openapi.json
  - Domain: ../../tools/pr-review/schemas/domain.openapi.json
  - Ledger: ../../tools/pr-review/schemas/ledger.schema.json
  - Probe: ../../tools/pr-review/schemas/probes-file.schema.json
---

# ADR 0009: PR Review Governed by Isolated Controllers and Boxed [Subagents][Subagent]

## Date

2026-04-13

## Context

Evaluating a pull request against all governance rules exceeds the attention span of one [AI agent] prompt when one [AI agent] fetches the diff, reads the repository, evaluates rules, and posts comments.

## Decision

The `pr-review` tool separates orchestration, rule evaluation, and host communication behind [Main Controller], [Probe Controller], and boxed [Subagents][Subagent]:

1. Host adapters fold vendor payloads into one host-agnostic [Domain] model at the [Perimeter]. Every failed host call returns a schema-defined error so the [AI agent] stops and reports.
2. [Main Controller] prepares the change, unpacks the surface, spawns boxed [Subagents][Subagent] per [Probe] with restricted tool permissions, and reports review status. The main [AI agent] never evaluates rules.
3. Each [Subagent] reads its instructions and surface pages through [Probe Controller] and reports one verdict per assigned rule to [Ledger]. [Probe Controller] validates every verdict against the surface and posts the report once all rules have verdicts.

## Glossary

### Subagent

An isolated [AI agent] spawned with restricted tool permissions to evaluate one [Probe].

Forms: Subagents

[Subagent]: #subagent
[AI agent]: ../../rules/Definitions.yaml#ai-agent
[Main Controller]: ../../tools/pr-review/schemas/review-tool.openapi.json
[Probe Controller]: ../../tools/pr-review/schemas/review-tool-probe.openapi.json
[Domain]: ../../tools/pr-review/schemas/domain.openapi.json
[Perimeter]: ../../rules/Definitions.yaml#perimeter
[Probe]: ../../tools/pr-review/schemas/probes-file.schema.json
[Ledger]: ../../tools/pr-review/schemas/ledger.schema.json
