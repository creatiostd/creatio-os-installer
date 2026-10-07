---
name: codebase-design
description: Compatibility reference for module boundaries, interfaces, seams, adapters, locality, leverage, and depth. In creatio-os-installer it defers architecture decisions to canonical repository contracts.
version: 1.0.0
---

# Codebase Design Compatibility Reference

Use this skill as design vocabulary, not as architecture authority.

For `creatio-os-installer`, first read the repository implementation control,
continuity protocol, active Phase/Work Unit contract, and the Codex skill
compatibility manifest. Use Graphify only as a navigation index and verify
decisions against live files.

Evaluate a proposed seam with these terms:

- **module**: a cohesive unit with one responsibility and a small public surface;
- **interface**: the stable contract callers depend on;
- **seam**: the public boundary where behavior can be exercised or substituted;
- **adapter**: translation at a boundary without owning upstream authority;
- **locality**: keep a decision close to the data and behavior it governs;
- **leverage**: prefer one stable boundary that removes repeated special cases;
- **depth**: hide implementation complexity behind a simpler public contract.

When the right seam is already defined by a canonical Creatio contract, use it.
When it is unresolved and materially changes architecture or authority, surface
the alternatives and preserve the human/phase gate. Do not create a new
architecture source, provider policy, or promotion decision from this skill.
