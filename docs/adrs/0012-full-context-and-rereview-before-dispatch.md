---
references:
  - Definitions: ../../rules/Definitions.yaml
---

# ADR 0012: Prepare Full Context and Re-Review State Before Dispatching Probes

## Date

2026-12-29

## Context

A [Verdict] evaluates [Full context]—the [Checkout] and [Surface] together with every changed [File] in full, call sites of changed public symbols, and covering [Verification code]. On a re-review, the [Surface] also depends on prior review threads. Spawning probes directly inside preparation leaves probes without full context and without reconciled thread state.

## Decisions

1. **Separate preparation from probe dispatch.** Preparation **MUST** fetch the [Change], unpack the [Checkout], and return without spawning probes. Probes **MUST** be dispatched only after the main agent has assembled [Full context] and finalized the [Surface].

2. **Collect full context before dispatch.** Before dispatching probes, the main agent **MUST** collect call sites of changed public symbols and covering [Verification code] from the [Checkout] and make them available to subagents alongside every changed [File] in full.

3. **Reconcile threads and surface on re-review.** On a re-review, before dispatching probes, the main agent **MUST** close resolved threads on the host and reduce or extend the [Surface] accordingly. Diffs unchanged since the prior review **MUST NOT** be part of the [Surface].

4. **Settle author-closed threads by evidence and rule ladder.** When the author has closed a thread:
   - If the author closed it with a comment, the main agent **MUST** read the comment.
   - If the closure cites a work item or another pull request, the main agent **MUST** verify the link and, if valid, accept the closure directly.
   - Otherwise, the main agent **MUST** climb the governance ladder (`Rule` → `Principle` → `Rationale` → `Axiom` → `Value`) and delegate to a reasoning subagent to settle the dispute, reopening the thread if the closure is invalid.

5. **Cap thread reopening.** If a thread remains unsettled on a second revisit, the main agent **MUST NOT** reopen the thread again.

[Verdict]: ../../rules/Definitions.yaml#verdict
[Full context]: ../../rules/Definitions.yaml#full-context
[Checkout]: ../../rules/Definitions.yaml#checkout
[Surface]: ../../rules/Definitions.yaml#surface
[File]: ../../rules/Definitions.yaml#file
[Verification code]: ../../rules/Definitions.yaml#verification-code
[Change]: ../../rules/Definitions.yaml#change
