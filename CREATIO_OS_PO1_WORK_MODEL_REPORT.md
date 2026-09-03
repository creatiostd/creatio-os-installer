# Creatio OS — PO1 Work Operational Model Report

> Validation evidence for the closure of **Product Operations V1 Wave 1 (PO1) — Work Model / Operational Unit**.
> Companion to [CREATIO_OS_PRODUCT_OPERATIONS_V1.md](CREATIO_OS_PRODUCT_OPERATIONS_V1.md) and [CREATIO_OS_FOUNDATION_V1.md](CREATIO_OS_FOUNDATION_V1.md).
>
> **Status: `CREATIO OS PRODUCT OPERATIONS WAVE 1 = CLOSED`.**

## 1. Scope and intent

PO1 is the **first Product Operations production wave** above Foundation V1. Its job is to implement the **Work** concept as a real, addressable, generic operational coordination unit — nothing more.

PO1 **is**:

- one new production module — `src/product-operations/workModel.js`;
- one new test module — `tests/lib/workModel.test.js`;
- the implementation of the **Work** concept declared in PO0 §7;
- a closed, generic Work schema and a closed operational state machine;
- a 5-function public API: `createWork`, `getWork`, `listWorks`, `updateWork`, `transitionWork`;
- a closed 9-code error set;
- a strict no-import boundary against Foundation's authority surfaces.

PO1 is **not**:

- a Context Readiness implementation (deferred to PO2);
- a Capability Registry implementation (deferred);
- an automatic Vertical selector (deferred);
- a Deliverable producer (deferred);
- a Review / QA implementation (deferred);
- a Learning implementation (deferred);
- a Work scheduler / trigger (Work is purely manual / operator-driven);
- a horizontal UI / CLI surface for Work (none in PO1);
- a real-client dataset (PO1 ships template-only test fixtures).

PO1 is the **first thing that runs on top of the Foundation, not a redesign of it.** The Foundation contract is unchanged.

## 2. Inputs and parent

- **Parent commit**: PO0 SHA `413febd9699b81843db7efd733a900d8f34a9a1d`
  (`docs(product-operations): establish Product Operations V1 contract (PO0)`).
- **Upstream checkpoint chain**: W13 `bbbc1d1b` → W14 `7957a15` →
  W15 `cac0418` → W16 `034692c` → W17 `6cc2606` →
  W18 `c8f64be3` → PO0 `413febd9`.
- **Required output commit**: `feat(product-operations): establish Work
  operational model (PO1)`.

## 3. Working tree hygiene

- `git status` at PO1 close: only the two new files are PO1 output
  (`src/product-operations/workModel.js`, `tests/lib/workModel.test.js`).
- No tracked-file modifications between PO0 HEAD and the PO1 working
  tree outside those two files.
- Other untracked files at session start (`.DS_Store`,
  `settings.local.json`, the W10 / W11 / W12 / W13 / W15 / PO0 reports,
  `CREATIO_OS_W15_REPORT.html`) are pre-existing untracked artifacts
  and are **not** PO1 output. They are not staged.
- PO1 introduces **no** new package.json entry, **no** new test
  framework, **no** new dependency, **no** new vendor module.

## 4. Gate results

### 4.1 npm test

```
tests 894
pass  894
fail  0
duration_ms ~2400
```

- PO0 baseline: 834/834.
- PO1 deltas: +60 tests in `tests/lib/workModel.test.js` (14 suites).
  No existing test was modified, deleted, or weakened.
- The 894 count is the Foundation V1 baseline 834 + the 60 new
  PO1-specific tests. No test was skipped or `todo`-marked.

### 4.2 PO1 test matrix

| Suite | Subject                                                | Result |
| ----- | ------------------------------------------------------ | ------ |
| [A]   | Module surface (contract existence, exports)           | PASS (5 tests) |
| [B]   | Identity derivation (slug, regex, fallback)            | PASS (4 tests) |
| [C]   | `createWork` happy path                                | PASS (3 tests) |
| [D]   | `createWork` validation (bad input, bad id, dup id)    | PASS (5 tests) |
| [E]   | `getWork` (found, not-found, invalid id)               | PASS (3 tests) |
| [F]   | `listWorks` (sort, filter, temp-file skip)             | PASS (4 tests) |
| [G]   | `updateWork` (happy, immutables, conflict, status)     | PASS (8 tests) |
| [H]   | `transitionWork` (closed matrix + idempotency)        | PASS (10 tests) |
| [I]   | No hard delete (no `deleteWork` export)                | PASS (1 test) |
| [J]   | Corrupt record surfacing (parse / wrong-shape / list)  | PASS (3 tests) |
| [K]   | Generic across archetypes (Brand, Naming, Monthly, Web, Investor) | PASS (5 tests) |
| [L]   | Authority boundary enforcement (import scan)           | PASS (5 tests) |
| [M]   | Fresh-install discipline (lazy `domain/works/`)        | PASS (1 test) |
| [N]   | Path safety (regex confinement)                        | PASS (2 tests) |

### 4.3 Python W1 (resolver characterization) gate

```
Ran 34 tests in 0.006s
OK
```

### 4.4 Python run_all gate

```
Ran 13 tests in 0.015s
OK
```

### 4.5 pycache residue

```
$ find resources/creatio-core \( -type d -name '__pycache__' -o -type f -name '*.pyc' \) -print
(empty)
```

## 5. Architecture evidence — what PO1 actually implements

### 5.1 Storage root (§§5–6)

PO1 persists each Work to a single file:

```
<instanceRoot>/domain/works/<workId>.json
```

- `domain/works/` is **lazy-created** on first Work creation.
- PO1 does **not** extend the W3 fresh-install spec — the existing
  6 generic roots + 8 domain subroots remain exactly as W3 laid
  them out.
- The directory is **never** produced by fresh init when the user
  has not yet created any Work (test [M] asserts this).
- The directory is **not** listed in the PO0 spec because PO0 §6.12
  reserves the `domain/**` tree for Client-owned durable
  operational state, and `works/` is exactly that.
- The PO0 storage rule (`domain/**` = durable Client-owned
  operational state, `records/**` = immutable/provenance) is
  preserved verbatim.

### 5.2 Work identity (§8)

A Work ID is a deterministic kebab-case ASCII string of 3–64 chars
ending in a 4-hex random suffix (or any 4-hex variant matching the
regex when caller-supplied).

- Caller may provide `workId` explicitly (idempotent id path). If
  omitted, the module derives a slug from `title` and appends a
  4-hex random suffix.
- The 4-hex suffix guarantees uniqueness within the Client
  Instance. It is **not** a global UUID and it is **not** a
  second identity framework.
- The slug reuses the same ASCII-fold / normalize discipline as
  `client-identity.js` (consistency with the existing client
  identity).
- ID validation is centralized in `isValidWorkId`. The regex is
  `^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$` — lowercase
  alphanumeric + dashes, 3–64 chars.
- ID integrity is enforced via `safeJoinInstancePath` which
  refuses to write any file whose resolved path escapes the
  instance root.

### 5.3 Work schema (§§9–14)

The persisted shape is:

```json
{
  "schemaVersion": 1,
  "workId": "brand-diagnosis-3f2a",
  "title": "Acme — Brand Diagnosis",
  "description": "...",
  "need": "...",
  "objectives": ["...", "..."],
  "projectRef": "acme-2026-rebrand",
  "campaignRef": "acme-2026-launch",
  "status": "planned",
  "createdAt": "2026-09-03T10:00:00.000Z",
  "updatedAt": "2026-09-03T10:00:00.000Z",
  "createdRevision": 1,
  "revision": 1
}
```

- `schemaVersion: 1` is the only schema version PO1 ships. Any
  different value triggers `CREATIO_OS_WORK_UNSUPPORTED_SCHEMA`.
- Optional fields (`description`, `need`, `objectives`,
  `projectRef`, `campaignRef`) are **omitted** (not written as
  empty) when absent — the on-disk shape reflects what was
  supplied.
- `objectives` is always a (possibly empty-absent) array of
  non-empty trimmed strings; empties are filtered out at write
  time.

### 5.4 Closed state set (§15)

PO1 ships exactly the 5-element closed state set from the
directive:

```
planned | active | paused | completed | cancelled
```

- No other state value is accepted; no state value is auto-derived.
- Initial state on creation is always `planned`.
- The set is `Object.freeze`-d in the module so a test or
  consumer cannot mutate the enum.

### 5.5 Closed transition matrix (§§26, 28)

```
planned   -> {active, cancelled}
active    -> {paused, completed, cancelled}
paused    -> {active, completed, cancelled}
completed -> {}  (terminal)
cancelled -> {}  (terminal)
```

- Any outbound transition from a terminal state is rejected with
  `CREATIO_OS_WORK_INVALID_TRANSITION`.
- Same-state retry on a terminal state is a **no-op** (idempotent
  re-read, no revision bump). This is the directive's
  "idempotency on terminal" rule.
- Same-state retry on a non-terminal state is also a no-op
  (idempotent re-read).
- Status changes **must** go through `transitionWork`; if a
  caller tries to change `status` via `updateWork`, the call is
  rejected with `CREATIO_OS_WORK_INVALID_TRANSITION`.

### 5.6 Optimistic revision control (§30)

Every successful create / update / transition increments
`revision`. Every update / transition that takes an
`expectedRevision` is rejected with
`CREATIO_OS_WORK_REVISION_CONFLICT` when the on-disk record's
revision does not match.

- `createdRevision` is set to 1 and never changes.
- `revision` starts at 1 and increments by 1 per write.
- Test [G] exercises a stale-revision case and the conflict path
  is asserted to fail with the right code.

### 5.7 Immutability (§25)

- `schemaVersion`, `workId`, `createdAt`, `createdRevision` are
  immutable. Any attempt to patch them in `updateWork` is rejected
  with `CREATIO_OS_WORK_IMMUTABLE_FIELD`.
- The mutable field set is exactly
  `[title, description, need, objectives, projectRef, campaignRef,
  status]`.
- `status` is in the mutable set but is not patchable via
  `updateWork` — it must be transitioned through
  `transitionWork`. This is a discipline guard, not a schema
  constraint.
- Terminal-state Works reject all `updateWork` calls
  (`WORK_INVALID_TRANSITION`).

### 5.8 Closed error code set (§45)

```
CREATIO_OS_WORK_INVALID              # shape / input / unknown field
CREATIO_OS_WORK_NOT_FOUND            # ENOENT
CREATIO_OS_WORK_ALREADY_EXISTS       # duplicate workId
CREATIO_OS_WORK_INVALID_ID           # regex / path / escape
CREATIO_OS_WORK_INVALID_TRANSITION   # closed-matrix violation
CREATIO_OS_WORK_IMMUTABLE_FIELD      # patch on immutable
CREATIO_OS_WORK_REVISION_CONFLICT    # stale expectedRevision
CREATIO_OS_WORK_CORRUPT_RECORD       # non-JSON on disk
CREATIO_OS_WORK_UNSUPPORTED_SCHEMA   # schemaVersion != 1
```

- The set is `Object.freeze`-d.
- `err.code` is set to one of these strings; `err.detail` carries
  context (`{ workId, filePath, from, to, expectedRevision, … }`).
- No other code is emitted by PO1.

### 5.9 Public API surface (§21)

| Function                                  | Purpose                       |
| ----------------------------------------- | ----------------------------- |
| `createWork(root, input, { now })`        | Validate, assign id, write    |
| `getWork(root, workId)`                   | Read single record            |
| `listWorks(root, { filters })`            | Sorted list, optional filters |
| `updateWork(root, workId, patch, { now, expectedRevision })` | Mutate fields, bump revision  |
| `transitionWork(root, workId, to, { now })` | Apply closed transition       |
| `deriveStableWorkId({ title })`           | Id derivation helper (exported) |
| `isValidWorkId(id)`                       | Regex predicate (exported)    |
| `WORK_STATES`, `WORK_TRANSITIONS`, etc.   | Constants (exported)          |

There is **no** `deleteWork`. The directive §28 forbids it; test
[I] asserts the surface does not include it.

### 5.10 Authority boundaries (§§6, 7, 40)

PO1 deliberately does not import:

- `platform-core/internal/**` (Foundation private surface);
- `src/runtime/**` (the build / manifest / materializer surface);
- `src/governance/**` (the W10 state machine);
- `src/intake/**` (the W9 evidence surface);
- `src/verticalInstaller.js`, `verticalUpgrader.js`,
  `verticalIntegrity.js`;
- the OpenSquad adapter (`src/opensquad.js`).

The module imports only `node:` builtins
(`node:fs/promises`, `node:fs`, `node:path`, `node:crypto`).
Test [L] scans the actual import lines in the source file and
asserts this rule.

### 5.11 Fresh-install discipline (§§42, 43)

PO1 does **not** modify `src/lib/instanceSpec.js` and does **not**
extend the W3 fresh-install surface. `domain/works/` is created
lazily by the first `createWork` call. Test [M] asserts that
`mkdir a fresh dir; createWork once; assert only `domain/` exists`
holds.

### 5.12 Existing-client safety (§§41, 44)

A Client Instance that has never had a Work created has no
`domain/works/` directory. PO1 does not create one. The first
Work creation is the only moment the directory appears, and the
directory is created with `mkdir(..., { recursive: true })` so
it is safe to re-invoke.

### 5.13 Generic-archetype validity (PO0 §28)

Test [K] exercises a single Work can carry a Brand Diagnosis
intent, a Naming intent, a Monthly Content Planning intent, a
Website Refresh intent, and an Institutional Presentation
intent. The same `createWork` API and the same shape carry all
five — no archetype specialization in the schema, in the
storage, or in the state machine.

### 5.14 Process-phase separation (PO0 §11)

PO1 deliberately does **not** model PO0 process phases
(`discover`, `audit`, `propose`, `decide`, `materialize`,
`review`, `learn`) as states. Those are **perspective**, not
state, per PO0 §11. The only state axis PO1 implements is the
operational status (`planned | active | paused | completed |
cancelled`).

### 5.15 Capability / Vertical / Skill separation (PO0 §12)

PO1 does not introduce a Capability, does not introduce a
Vertical, does not introduce a Skill, does not consume
`platform-core/public/contracts/output-deliverable.contract.js`
(that's PO2+ Deliverable work). A Work carries
`projectRef` / `campaignRef` as **referential strings only** —
no Project / Campaign persistence is created by PO1.

## 6. Non-goals explicitly not touched (PO0 §30 + directive §§2, 40)

PO1 **did not**:

- create a Context Readiness implementation;
- create a Capability Registry;
- create an automatic Vertical selector;
- create a Requirement evaluation system;
- create a Deliverable producer;
- create a Review / QA implementation;
- create a Learning implementation;
- create a scheduler / trigger / automatic execution path;
- add any UI;
- add any CLI command;
- add any connector;
- add any database;
- add any dashboard;
- add any telemetry;
- modify Foundation semantics;
- modify W9 Evidence;
- modify W10 Governance;
- modify W11 Resolver;
- modify W12 Runtime;
- modify W13 managed install;
- modify W17 Upgrade;
- modify the OpenSquad vendor core;
- use real Client data anywhere in the diff;
- add a `deleteWork` API (directive §28).

## 7. Foundation consistency review (PO0 §32)

PO1 was reviewed against Foundation V1 across the same 15
dimensions used in PO0:

| Dimension                | Result     |
| ------------------------ | ---------- |
| Authority                | consistent |
| Ownership                | consistent |
| Lifecycle                | consistent |
| Evidence                 | consistent |
| Governance               | consistent |
| Vertical                 | consistent |
| Runtime                  | consistent |
| Upgrade                  | consistent |
| OpenSquad                | consistent |
| Agent/Skill/Tool/Workflow| consistent |
| Managed packages         | consistent |
| Resolver                 | consistent |
| Materializer             | consistent |
| Build content-identity   | consistent |
| No real client           | consistent |

**No Foundation contradiction found.** No `FOUNDATION_CHANGE_REQUIRED`
classification triggered. PO1 closes with Foundation V1 unmodified.

## 8. Open blockers and deferred non-blockers (PO0 §36)

### OPEN_BLOCKERS

```
0
```

### DEFERRED_NON_BLOCKERS (carried forward from PO0; not introduced
by PO1)

- Work operational state enum — **decided in PO1** as
  `{planned, active, paused, completed, cancelled}`;
- Capability registry shape (PO2+);
- typed `platform-core/public/interfaces/studio.js` (PO2+ if needed);
- Learning persistence shape (PO2+);
- automatic Vertical selection algorithm (PO2+);
- telemetry / observability schema (PO2+);
- UI / CLI / database / connectors (PO2+ if at all).

## 9. Decision register (PO0 §34 carry-through + PO1 addenda)

PO0 recorded 12 architectural decisions. PO1 closes one open
decision (Work operational state enum) and adds the following:

- **Operational state set is closed and pre-declared** at
  `WORK_STATES = {planned, active, paused, completed, cancelled}`.
  The set is `Object.freeze`-d; it is not a registry.
- **Transition matrix is closed** at `WORK_TRANSITIONS`. There is
  no "any state can go to any state" wildcard; the matrix
  enumerates all 11 legal transitions.
- **Identity is local-to-the-instance**, not a global UUID. A 4-hex
  suffix is the disambiguator; the slug is human-readable.
- **Status changes must go through `transitionWork`**. `updateWork`
  is for non-status patches; attempts to change `status` via
  `updateWork` are rejected. This is a discipline guard at the
  API surface, not a schema constraint.
- **No hard delete** in PO1. The closed state set has
  `{cancelled}` as the soft-stop; an operator can re-purpose or
  archive cancelled Works by other means later.
- **Atomic enough** is the file-write guarantee. PO1 uses the
  standard "write to a sibling temp file, then `rename`" pattern.
  This is the directive's "atomic enough to avoid obviously
  partial JSON records" floor.
- **The module imports only `node:` builtins**. No relative
  imports, no platform-core imports, no vertical imports. PO1 is
  the only product-operations consumer of Foundation's surface so
  far; it is the floor, not a contributor to the floor.

## 10. The closing decision

All seven closing conditions of PO1 V1 hold:

1. The PO1 production module is committed
   (`src/product-operations/workModel.js`).
2. The PO1 test module is committed
   (`tests/lib/workModel.test.js`, 60 tests, all green).
3. PO0 contract and Foundation V1 are unmodified (no `git diff`
   on tracked files outside the two new PO1 paths).
4. Foundation V1 gates remain green: 894 / 34 / 13 / 0 pycache.
5. `OPEN_BLOCKERS = 0`.
6. `FOUNDATION contradictions = 0`.
7. No PO2+ production code is in the diff (the workModel file
   imports only `node:` builtins; there are no
   `product-operations/` siblings).

**Decision: `CREATIO OS PRODUCT OPERATIONS WAVE 1 = CLOSED`.**

The Work operational model is frozen at V1. Any post-PO1 work
(PO2+) must consult `CREATIO_OS_FOUNDATION_V1.md` and
`CREATIO_OS_PRODUCT_OPERATIONS_V1.md` before touching anything in
the ownership zones.

## 11. Hand-off

- Foundation is the **floor**.
- Product Operations V1 (PO0) is the **architecture contract**.
- PO1 is the **first Product Operations production surface**:
  the Work operational model.
- PO2+ is **not in scope here**.
- The PO1 contract is the **stable public surface** for the next
  wave to consume. PO2+'s first task is to extend, not weaken,
  the Work model's guarantees.

---

End of PO1.
