---
references:
  - Definitions: ../../rules/Definitions.yaml
---

# ADR 0014: Enumerated Telemetry Measure Points

## Date

2027-01-02

## Context

Runtime [Telemetry] must stay minimal, uniform, and non-intrusive without wrapper proliferation across call sites. Emitting observations must never throw into production control flow or force callers to thread effect or promise types.

## Decision

All runtime [Telemetry] **MUST** be emitted exclusively through a single regulated, non-throwing `void` `measure` method over a closed enumeration of exact measure points. The `measure` method **MUST NOT** throw and **MUST NOT** return `Effect` or `Promise` to callers; OpenTelemetry export is flushed once at process exit.

The closed enumeration of measure points is:

1. `review.prepared`
2. `review.dispatched`
3. `probe.spawned`
4. `probe.acknowledged`
5. `probe.ack.refused`
6. `probe.respawned`
7. `probe.verdict.recorded`
8. `probe.verdict.refused`
9. `review.posted`
10. `cli.command.failed`

[Telemetry]: ../../rules/Definitions.yaml#telemetry
