---
references:
  - Definitions: ../../rules/Definitions.yaml
---

# ADR 0013: PR Review Objectives Above All

## Date

2026-12-29

## Context

Design and implementation trade-offs for the `pr-review` skill and its tool require a single, unambiguous hierarchy of objectives so no local convenience, agent-specific shortcut, or partial review can displace what the skill exists to deliver.

## Decision

The following six objectives **MUST** govern every decision for the `pr-review` skill and its tool, taking precedence above all other considerations:

1. **Review every [Change] against all [Rule]s.** The [Ledger] **MUST** hold a row with a [Verdict] for every [Rule]; a review with a missing row **MUST NOT** be posted.
2. **Eliminate [AI agent] bias.** No [AI agent] chooses which [Rule]s apply, what the [Surface] is, or what the outcome is; the tool decides those in code, and each probe is boxed to its own [Rule]s and permissions.
3. **Waste no tokens on [AI agent]s working out what to do.** An [AI agent] is handed its next command and only the shapes that command uses.
4. **Remain [AI agent] agnostic.** The same skill **MUST** run unchanged across `opencode`, `claude`, `copilot`, and `agy`, with nothing depending on any one of them.
5. **Distribute through industry-standard mechanisms.** The skill **MUST** install through a standard plugin or package mechanism with no bespoke install script.
6. **Remain externalizable and usable by humans.** A person **MUST** be able to run the tool directly without imitating an [AI agent]'s session.

[Change]: ../../rules/Definitions.yaml#change
[Rule]: ../../rules/Definitions.yaml#rule
[Ledger]: ../../rules/Definitions.yaml#ledger
[Verdict]: ../../rules/Definitions.yaml#verdict
[AI agent]: ../../rules/Definitions.yaml#ai-agent
[Surface]: ../../rules/Definitions.yaml#surface
