---
references:
  - Definitions: ../../rules/Definitions.yaml
---

# ADR 0013: PR Review Objectives Above All

## Date

2026-12-29

## Decision

The following six objectives **MUST** govern every decision for the `pr-review` skill and its tool, taking precedence above all other considerations:

1. **Review a [Change] against all [Rule]s.**
2. **Eliminate [AI agent] bias.**
3. **Waste no tokens on [AI agent]s working out what to do.**
4. **Remain [AI agent] agnostic.**
5. **Distribute through industry-standard mechanisms.**
6. **Remain externalizable and usable by humans.** A person **MUST** be able to run the tool directly without imitating an [AI agent]'s session.

[Change]: ../../rules/Definitions.yaml#change
[Rule]: ../../rules/Definitions.yaml#rule
[AI agent]: ../../rules/Definitions.yaml#ai-agent
