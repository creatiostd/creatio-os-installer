# P6-WU3 — Governed Institutional Memory lifecycle (001)

Status: **IMPLEMENTED + ACCEPTED — P6-WU4 authorized**

```yaml
work_unit: P6-WU3
phase: 6
owner: codex
worktree: .worktrees/claude-phase5
branch: claude/phase-05-production-execution
approved_boundary: P6-WU1 A1-A8
implementation_status: complete
acceptance_status: accepted
accepted_at: 2026-09-24
```

## 1. Implemented scope

P6-WU3 adds a bounded, deterministic and read-only Institutional Memory view
over the existing governed lifecycle. It does not create a second memory writer
or reinterpret Runtime, Work or Deliverable state as canonical institutional
memory.

Implemented:

- executable Institutional Memory request/view validation in
  `platform-core/public/contracts/context-memory.contract.js`;
- read-only lifecycle view in `src/context-memory/institutional-memory.js`;
- semantic client identity validation against the selected instance;
- explicit semantic target and candidate selection only;
- bounded reads over canonical context, promotions, decisions, approvals and
  candidates;
- current, superseded, pending, stale-approval and canonical-drift states;
- deterministic immutable `view_id`, provenance and budget accounting;
- scan, record-output and canonical-content byte budgets;
- omission of physical paths, provider-local identifiers and Runtime locators;
- explicit proof that Runtime/Work/Deliverable artifacts are not durable memory;
- preservation of
  `src/governance/canonicalContextPromotion.js#promoteApprovedCandidate` as the
  only Phase 6 canonical-context writer.

## 2. Acceptance evidence

Focused P6-WU3 acceptance and adjacent Phase 6/governance regression at the
implementation checkpoint:

```text
48/48 passing
```

Full repository regression at the same checkpoint:

```text
2431 total
2430 passing
1 failing
```

The sole failure was the already-known
`tests/product-operations/po8RealUseReadiness.test.js` A1 branch gate. The
active branch is `claude/phase-05-production-execution`; the gate permits only
`main` or `cru1-prep-corrective`. It was preserved without weakening or bypass.

`git diff --check` was clean at the P6-WU3 acceptance checkpoint.

## 3. A1-A8 preservation

1. Instance roots remain internal and client identity is semantic.
2. Memory reads are selective and bounded; there is no arbitrary workspace scan.
3. Public memory output is deterministic, immutable and inspectable.
4. No provider, database, vector, embedding or cloud dependency enters the
   canonical contract.
5. Freshness, supersession, drift and unresolved lifecycle states remain explicit.
6. Scan, record and content budgets are hard limits.
7. Canonical promotion stays exclusively behind the existing governed writer.
8. Memory reads grant no execution, provider, publication, spending, Work-state
   or promotion authority.

## 4. Closure

P6-WU3 is closed. P6-WU4 may bind a validated `ResolvedContext` into the
existing execution path as read-only semantic context, while preserving all
Phase 5 authorization and Runtime boundaries.
