# CREATIO-ARCH-10 — Post-Build Baseline

Status: **IMPLEMENTED AND REGRESSION-VALIDATED**

Validated against the live worktree on 2026-09-22. This report records the
physical result of the three implementation units authorized by
`creatio-runtime-execution-build-decision-v1.md`. It does not create a new
authority, redesign ARCH-10, or close explicitly deferred work.

## 1. Validation result

| Build unit | Candidates | Result |
| --- | --- | --- |
| BUILD-UNIT-01 | C01, C02, C03, C09 | CERTIFIED |
| BUILD-UNIT-02 | C05, C06, C07, C09 | CERTIFIED |
| BUILD-UNIT-03 | C08, C09 | CERTIFIED |

Machine evidence:

- targeted AI Loop stabilization gate: 81/81 passed;
- complete repository regression: 2193/2193 passed;
- `git diff --check`: passed;
- no repository-root Runtime state was produced by validation;
- no commit was created by validation.

## 2. BUILD-UNIT-01 — Execution Control physical separation

Certified live state:

- `src/execution-control/routing/engine-resolver.js` exists;
- `src/execution-control/routing/anti-fallback.js` exists;
- `src/execution-control/context/creator-critic-isolation.js` exists;
- the three former co-located Product Operations files are absent;
- `src/product-operations/exec-context/exec-context-builder.js` remains in
  Product Operations;
- FAST-5B consumes the new Execution Control paths;
- no `src/execution-control/index.js` compatibility barrel exists;
- no C04 authorization extraction was performed.

Authority result: the change is physical separation only. Work, Deliverable,
Review, QA, Governance, and canonical Context authority remain unchanged.

## 3. BUILD-UNIT-02 — Runtime boundaries

Certified live state:

- `src/runtime/execution-runtime.js` exposes
  `executeAdmittedRequest(request, { instanceRoot })`;
- the facade consumes an admitted request without re-running readiness,
  authorization, executor selection, or adapter selection;
- `execution_id`, semantic `build_ref`, session ownership, and operational
  failure provenance remain separated;
- `fs_key` and physical Runtime paths do not cross the facade result;
- `src/runtime/build-reference.js` provides the read-only semantic lookup;
- Product Operations uses `lookupRuntimeBuildReference` rather than deriving
  Runtime physical storage paths;
- no Runtime barrel was created;
- `materializer.js` remains the Runtime internal implementation and retains
  its temporary historical surface.

Authority result: Runtime owns derived build, materialization, session,
workspace, and failure state. It does not own Work, Deliverable, Review, QA,
Governance, or adapter-selection policy.

## 4. BUILD-UNIT-03 — Explicit adapter binding

Certified live flow:

```text
request.execution_binding.adapter
  -> executeAdmittedRequest
  -> Runtime-internal adapterBinding / derived-output emitter
  -> materializeResolution
  -> adapter-owned compatibility output
```

Verified properties:

- no `resolutionBindsOpenSquad` implementation remains;
- no executable `vertical.* -> opensquad` inference remains;
- missing or non-OpenSquad bindings do not emit OpenSquad compatibility;
- explicit `adapter: "opensquad"` is the only path that emits the temporary
  compatibility artifact;
- `materializer.js` contains no OpenSquad-specific import, path, or provider
  classification;
- the adapter owns `LEGACY_COMPATIBILITY_DERIVED_OUTPUT` creation;
- Runtime reports the consumed binding but does not select or replace it.

### Documentation reconciliation

The first BUILD-UNIT-03 instruction prohibited a direct facade import of the
OpenSquad adapter. Later corrective work units introduced a generic
`derivedOutputEmitter` seam while leaving the explicit adapter invocation in
the Runtime facade. The canonical ARCH-10 contracts take precedence and allow
Runtime to invoke an adapter only through an explicit upstream binding:

- Runtime may invoke adapter translation from an explicit binding;
- Runtime must not own adapter-selection policy;
- Vertical or artifact identity must not imply an adapter;
- adapter code owns provider/engine representation translation.

The live implementation satisfies those canonical constraints. The stricter
initial work-unit wording is therefore an intermediate instruction superseded
by the accepted corrective implementation, not an active architecture rule.

## 5. Deferred work preserved

The following remain deliberately open:

- **C04 — authorization extraction:** requires a separate architecture
  decision; FAST-1 and FAST-3 must not be moved wholesale;
- **C10 — temporary Runtime compatibility removal:** requires a consumer audit
  and proof that the facade/reference migration is complete;
- **formal Execution Control -> Runtime production wiring:** the facade and
  request contract exist, but production orchestration must be opened as its
  own bounded work unit;
- **adapter dispatch generalization:** the current explicit OpenSquad seam is
  sufficient for the only concrete adapter. A registry or provider taxonomy
  must not be invented before multiple real adapters require it.

## 6. Baseline limitations

- The repository worktree contains substantial pre-existing tracked and
  untracked work. Passing validation certifies behavior, not commit hygiene.
- Historical and intermediate work-unit documents retain pre-build snapshots
  and must not be used as current physical-state evidence.
- `README.md` still contains legacy installer-surface language and requires a
  separate documentation-alignment unit.
- This baseline does not claim the complete agency operating model exists. It
  closes the Runtime / Execution Control implementation foundation required to
  begin that work.

## 7. Decision

ARCH-10 immediate build scope is implemented and regression-validated.

The next authorized product step is to define the Agency Capability Model and
its evaluation contracts before adding more agents, skills, or Verticals.

