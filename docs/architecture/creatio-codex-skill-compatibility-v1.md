# Creatio Codex Skill Compatibility V1

Status: **PREPARED — NOT YET ACTIVATED**

Machine-readable policy:
`docs/architecture/creatio-codex-skill-compatibility-v1.yaml`.

## Purpose

This layer allows locally installed Codex skills to be used inside
`creatio-os-installer` without letting a third-party workflow become a second
source of architectural or execution authority.

Skills may provide methods for planning, debugging, TDD, review, parallel
investigation, worktree isolation, handoff, UI review, or completion checks.
They do not acquire authority to change the current Phase/Work Unit, promote a
checkpoint, select a provider, bypass a human gate, retry an uncertain side
effect, or reinterpret the canonical architecture.

## Precedence

Conflicts resolve through the repository authority chain first: current human
decision, live repository state, implementation control, canonical contracts,
accepted handoffs/evidence, and the active Phase/Work Unit. The compatibility
layer applies after those sources. The invoked skill workflow is below the
compatibility layer.

This means phrases inside a skill such as "binding authority", "always",
"required", or "must" govern that skill only where they remain compatible with
the repository's higher-priority contracts.

## Dependency repair

Dependency names are exact. `superpowers:test-driven-development` maps to the
canonical `test-driven-development` skill from the local Superpowers plugin
cache. It does **not** map to the separately installed `tdd` skill. The same
rule applies to `superpowers:using-superpowers`.

Three references had no installable local implementation and are repaired by
small, versioned compatibility shims in this repository:

- `codebase-design` supplies design/seam vocabulary while deferring Creatio
  architecture decisions to canonical repository contracts;
- `code-review` routes review behavior through the already installed requesting
  and receiving review skills while preserving Creatio gates;
- `grilling` makes `grill-me` functional as an explicit, read-only design
  interrogation flow.

No silent alias is allowed. If an exact dependency cannot be found, the
dependent skill fails closed.

## Adapted skills

`handoff` is adapted so its temporary-directory instruction never applies to a
Creatio continuity handoff. When continuity requires a handoff, the record must
be tracked under `docs/architecture/handoffs/` and follow the canonical schema.

`executing-plans` and `subagent-driven-development` may organize work only
inside an already-authorized Work Unit. Their plan/spec language, rulings,
commit cadence, reviewer results, model choices, fix loops, worktree flow, and
branch-finishing flow cannot supersede the repository authority chain.

`using-git-worktrees` and `finishing-a-development-branch` are guarded because
they can change Git topology or integrate work. They may not clean or relocate
pre-existing dirty work, and merge/push/delete/cleanup remain explicit human
decisions after canonical work-unit closure.

## Activation model

The skill set is never globally activated. After the activation gate passes,
Codex may invoke one skill at a time when the current task matches that skill's
declared mode. The manifest distinguishes advisory, conditional execution,
guarded execution, adapted, dependency-only, and explicit-user-invocation
modes.

Activation does not change the current implementation phase, owner, provider
policy, side-effect rules, or human authority.
