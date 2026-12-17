# ADR 0013: Probe Acknowledgement Gates Work and Verifies Full Instruction Reading

## Date

2026-12-03

## Context

A boxed probe [[AI agent]] that skims its instructions, truncates tool output, or begins calling commands without understanding the CLI contract wastes tokens, misses rules, and can fall for prompt injection embedded in the [[Change]] under review. Passive prose instructions alone provide no proof that a probe read all of its instructions or knows how to invoke the review tool before it starts inspecting the [[Surface]] and writing to the [[Ledger]].

## Decisions

1. **Every probe must complete an explicit acknowledgement handshake before any review work is unlocked.**
   - A newly created probe starts in the `unacknowledged` state.
   - Only `instructions`, `define`, and `ack` are permitted before acknowledgement.
   - `rules`, `next`, `prev`, and `report` are gated by the domain state and fail with `not-acknowledged` until the probe has acknowledged, without advancing `pageIndex` or mutating the [[Ledger]].

2. **Instructions are ordered into four parts with the acknowledgement sentence placed absolutely last.**
   - `instructions <probe>` returns the parts in strict order:
     1. Generic rules of engagement (`workflow`),
     2. Specific instructions for that probe (`context`, including whether its [[Surface]] is the diff or the full repository),
     3. Practical CLI usage (`usage`, derived from the probe OpenAPI [[Contract]]), and
     4. The acknowledgement request (`request`) at the very end so a skimming or truncated read cannot catch the required sentence.

3. **Acknowledgement validates an exact schema-defined sentence and re-issues full instructions on mismatch.**
   - The required sentence is defined once as a `const` in `probes-file.schema.json` and validated at the `ack` perimeter.
   - Sending the exact sentence transitions the probe's persisted state from `{ state: "unacknowledged" }` to `{ state: "acknowledged", pageIndex: 0, ledger: [] }` and returns the probe's `remaining` [[Rule]] IDs.
   - Sending any other text does not change state and returns the full `Instructions` payload (with exit code `1`) so the probe must read through to the end before retrying.
