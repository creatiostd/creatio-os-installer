---
name: grilling
description: Read-only interrogation workflow for sharpening a plan or design by exposing assumptions, unresolved decisions, constraints, failure modes, and acceptance criteria.
version: 1.0.0
---

# Grilling

Use only when the user explicitly invokes `grill-me` or asks for an intensive
interrogation of a plan or design.

Stay read-only. Ask the smallest set of high-impact questions needed to expose
unclear goals, assumptions, interfaces, constraints, failure modes, tradeoffs,
and acceptance criteria. Prefer one focused question or one tightly related
group at a time, and use each answer to choose the next question.

For `creatio-os-installer`, treat accepted canonical decisions, the current
Phase/Work Unit, provider boundaries, client isolation, authorization gates,
and tracked continuity rules as constraints. Do not reopen them unless the
human explicitly asks to reconsider them or live repository evidence shows a
direct contradiction.

Finish by separating confirmed decisions, remaining unknowns, and any question
that requires a human gate. Do not edit files, select providers, run mutations,
or promote architecture from this skill.
