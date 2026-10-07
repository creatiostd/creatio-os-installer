---
name: code-review
description: Compatibility review reference that routes review through installed requesting-code-review and receiving-code-review skills while preserving repository authority.
version: 1.0.0
---

# Code Review Compatibility Reference

For implementation review, use `requesting-code-review`. For feedback that is
being evaluated before edits, use `receiving-code-review`.

Inside `creatio-os-installer`, review is evidence. It does not close a Phase or
Work Unit, promote canonical architecture, authorize a side effect, or replace
a required human decision. Verify findings against the live repository,
current control file, active contracts, and relevant tests.

During a TDD refactor stage, review the public behavior first, then contract
clarity, boundary placement, failure behavior, client isolation, authorization
and side-effect gates, and regression risk. Refactoring stays inside the active
Work Unit and must preserve its verified behavior.
