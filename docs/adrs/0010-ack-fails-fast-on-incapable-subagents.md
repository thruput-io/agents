---
uql: 0.4.0
sha256: f818746c4f704edf92ccb406e910d595dccecf6226dd86d04a2cc32546dc0293
references:
  - Definitions: ../../rules/Definitions.yaml
  - Ack: ../../tools/pr-review/schemas/review-tool-probe.openapi.json
  - Probe: ../../tools/pr-review/schemas/probes-file.schema.json
---

# ADR 0010: [Ack] Fails Fast on Incapable [Subagents][Subagent]

## Date

2026-12-16

## Context

A boxed [Subagent] can stall or fail to invoke the review tool at startup. Waiting for the full execution deadline delays detection and recovery.

## Decision

[Ack] is a volatile liveness signal that detects incapable [Subagents][Subagent] early:

1. Instructions handed to a [Subagent] direct the [Subagent] to invoke [Ack] at startup.
2. Spawning a [Subagent] starts an acknowledgement timer. If [Ack] does not arrive before the acknowledgement timeout expires, the controller terminates and respawns the [Subagent].
3. Receiving [Ack] stops the acknowledgement timer and starts the execution timer.
4. [Ack] is volatile and never persists as review state.

## Glossary

### Subagent

An isolated [AI agent] spawned with restricted tool permissions to evaluate one [Probe].

Forms: Subagents

[Ack]: ../../tools/pr-review/schemas/review-tool-probe.openapi.json
[Subagent]: #subagent
[AI agent]: ../../rules/Definitions.yaml#ai-agent
[Probe]: ../../tools/pr-review/schemas/probes-file.schema.json
