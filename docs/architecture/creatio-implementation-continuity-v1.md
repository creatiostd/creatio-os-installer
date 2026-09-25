# Creatio OS Implementation Continuity V1

Status: **ACTIVE — CANONICAL CROSS-ENVIRONMENT IMPLEMENTATION PROTOCOL**

Machine-readable control:
`docs/architecture/creatio-implementation-control.yaml`.

## 1. Purpose

This protocol allows the implementation of `creatio-os-installer` to continue
across Codex Desktop, Claude Desktop, Codex in VS Code, and Claude in VS Code
without making any model conversation the source of architectural truth.

The repository is the continuity boundary. Models and providers are replaceable
execution resources. Architecture, evidence, human decisions, work scope, and
the current checkpoint remain repository-controlled.

## 2. Surface and provider policy

| Surface | Provider policy | Project role |
| --- | --- | --- |
| Codex Desktop | Native only | Implementer or reviewer |
| Claude Desktop | Native only | Implementer or reviewer |
| Codex in VS Code | Native or OmniRoute through the explicit selector | Implementer or reviewer |
| Claude in VS Code | Native or OmniRoute through the explicit selector | Implementer or reviewer |

OmniRoute configuration is restricted to VS Code. It must not alter either
Desktop application or install global provider variables in shell startup
files.

Separate VS Code profiles are **not required**. The existing selectors are
operational and provide an adequate boundary. Profiles may be reconsidered only
if a demonstrated isolation failure cannot be corrected inside the selectors.

## 3. Source-of-truth order

Every agent must resolve conflicts in this order:

1. explicit current human decision;
2. live repository contents and current Git state;
3. `creatio-implementation-control.yaml`;
4. current canonical architecture and contracts;
5. accepted tracked handoff and validation evidence;
6. local `.ai-loop` execution state;
7. conversational memory.

`.ai-loop/` is intentionally ignored by Git. It is useful for local execution
but cannot be the sole record required to resume work in another application,
provider, machine, branch, or worktree.

## 4. Mandatory start procedure

Before changing the repository, every Codex or Claude session must:

1. read `AGENTS.md` or `CLAUDE.md` as applicable;
2. read `docs/architecture/creatio-implementation-control.yaml`;
3. read the canonical documents referenced by the active checkpoint;
4. inspect `git status --short` and preserve pre-existing work;
5. verify the intended phase, owner, checkpoint, allowed paths, and human gates;
6. verify that the selected model supports the task's required capabilities;
7. run the checkpoint's baseline or targeted tests before broad edits when the
   work unit requires code changes.

No agent may infer permission from a previous chat when tracked state identifies
a pending human gate.

## 5. Provider or surface switch

A provider switch is an execution handoff, not an automatic retry.

Before switching, the active agent must stop at a safe boundary and record:

- work-unit identity and checkpoint;
- exact changed paths and Git status;
- completed and incomplete work;
- commands and tests already executed;
- failures, blockers, and limitations;
- applicable human decisions and pending human gates;
- the next safe action;
- any side effect that must not be repeated.

The destination agent must re-read the live files and verify the handoff. It
must not trust a summary that conflicts with the repository.

Automatic fallback is prohibited. An explicit Native/OmniRoute selection is
required. A failed mutation, external publication, credential operation,
promotion, or other side effect must never be repeated automatically after the
switch.

## 6. Capability gate

The selected model must be matched to the work unit rather than assumed to be
equivalent to another model. A work unit may require:

- repository read or write access;
- reliable tool calling;
- structured output;
- long-context inspection;
- image or document input;
- test execution;
- independent read-only review.

If a selected OmniRoute model lacks a required capability, it may assist with a
bounded compatible role but cannot claim completion of the work unit. The work
must fail closed or return to a compatible model.

## 7. Durable handoff

Incomplete cross-session or cross-owner work requires a tracked record under:

```text
docs/architecture/handoffs/
```

Every handoff must identify:

```yaml
handoff_id: HANDOFF-<FROM>-TO-<TO>-<NNN>
source_surface: codex-desktop | claude-desktop | codex-vscode | claude-vscode
source_provider: native | omniroute
destination_role: implementer | reviewer | next-phase-architect
phase: <number>
checkpoint: C0 | C1 | C2 | C3
worktree_status: clean | documented-dirty
completed_scope: []
changed_paths: []
required_tests: []
test_results: []
open_limitations: []
pending_human_decisions: []
non_repeatable_actions: []
next_safe_action: ""
```

The protocol in
`docs/architecture/claude-code-phases-5-7-9-implementation-protocol.md`
continues to govern ownership and the alternating Phase 4–10 pipeline.

## 8. Terminal boundaries

### Terminal do Mac

Use for installation, diagnostics, creation of isolated worktrees, and opening
the correct project. Do not export OmniRoute provider configuration globally.

### Terminal integrado do VS Code

Use for phase-local repository inspection, tests, Git checks, and execution of
the active Codex or Claude work unit. Confirm `pwd`, active branch, worktree, and
`git status --short` before edits.

## 9. Current checkpoint

The authoritative current checkpoint is stored in
`creatio-implementation-control.yaml`. At creation of this protocol, Phase 4
has complete controlled `PASS`, `REVISE`, and `BLOCK` discrimination for both
adaptive loops. The next boundary is an explicit human calibration decision,
followed by separate governed promotions and the Phase 4 to Phase 5 handoff.

