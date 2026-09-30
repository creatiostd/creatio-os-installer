# P6-WU2 — Client-isolated deterministic Context Resolver (001)

Status: **IMPLEMENTED + ACCEPTED — P6-WU3 authorized**

```yaml
work_unit: P6-WU2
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

P6-WU2 promotes the frozen Phase 6 context contract into an executable,
provider-neutral read boundary without adding persistence authority or Phase 7
connectors.

Implemented:

- executable `ContextRequest` and `ResolvedContext` validation in
  `platform-core/public/contracts/context-memory.contract.js`;
- read-only resolver in `src/context-memory/context-resolver.js`;
- semantic `client_slug` validation against the instance identity;
- explicit source resolution only, using an internal semantic source catalog;
- lexical and realpath containment checks preventing traversal and symlink
  escape across client instances;
- deterministic hierarchy/source/version ordering and deterministic
  `resolution_id`;
- hard `max_layers`, `max_items_per_layer`, `max_total_items`, and
  `max_total_bytes` budgets;
- explicit stale, superseded, conflict, rejection, precedence, provenance and
  budget accounting;
- immutable public results that omit physical paths, Runtime identifiers and
  provider-local identifiers;
- explicit specialization only; invalid references block readiness;
- no writes during context resolution.

## 2. Acceptance evidence

Focused Phase 6 / governance / identity / continuity validation:

```text
58/58 passing
```

Full repository regression:

```text
2422 total
2421 passing
1 failing
```

The sole failure is the pre-existing
`tests/product-operations/po8RealUseReadiness.test.js` A1 branch gate because
the active branch is `claude/phase-05-production-execution`; that gate requires
`main` or `cru1-prep-corrective`. It was not weakened or bypassed.

`git diff --check` is clean.

## 3. Frozen invariants preserved

1. `instanceRoot` remains an internal isolation boundary; public requests carry
   semantic client identity only.
2. Arbitrary recursive scanning remains forbidden.
3. Resolved context is deterministic, inspectable and immutable.
4. The canonical contract remains provider-neutral.
5. Freshness, precedence and conflicts are never silently resolved.
6. Context budgets are hard pre-execution limits.
7. `src/governance/canonicalContextPromotion.js` remains the sole Phase 6
   writer authorized to `domain/canonical-context/`.
8. Context resolution grants no execution, provider, publication, spending,
   legal, reputational or promotion authority.

## 4. Closure

P6-WU2 is closed. The next bounded unit is P6-WU3: Governed Institutional
Memory read/lifecycle integration. P6-WU3 may build a deterministic read model
over canonical context and governed lifecycle evidence, but must not introduce
another canonical writer, external connector, vector store, embedding provider,
automatic promotion path, or Runtime/agent memory authority.
