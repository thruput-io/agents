---
uql: 0.4.0
sha256: aa408e004f940ea87ad3a9ef909faad103ced2652a7fa471c95ffbbffb6b6f72
references:
  - Definitions: ../../rules/Definitions.yaml
---

# ADR 0007: Only `build.sh` Changes the [Working Directory]

## Date

2026-11-09

## Context

[Automation] tools resolve project configuration by walking upward from the [Working Directory]. Changing the [Working Directory] inside child [Shell Scripts][Shell Script] mutates process state and breaks relative paths.

## Decision

`build.sh` sets the [Working Directory] to the repository root. No other [Shell Script] in the repository changes the [Working Directory].

## Glossary

### Working Directory

The current directory of a running process from which relative paths resolve.

### Shell Script

An executable script run by a shell interpreter in the repository.

Forms: Shell Scripts

[Working Directory]: #working-directory
[Automation]: ../../rules/Definitions.yaml#automation
[Shell Script]: #shell-script
