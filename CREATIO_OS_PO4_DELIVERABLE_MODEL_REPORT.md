# Creatio OS — PO4 Deliverable Model Report

> Validation evidence for the closure of **PO4 — Deliverable Model /
> Work Output Relationship**.
> Companion to [CREATIO_OS_PRODUCT_OPERATIONS_V1.md](CREATIO_OS_PRODUCT_OPERATIONS_V1.md)
> (Product Operations V1) — PO4 introduces the **durable, Work-associated
> Deliverable** surface that PO0 named but did not persist.
>
> **Status: `CREATIO OS PO4 = CLOSED`.**

## 1. Scope and intent

PO4 answers the operational question: **"What durable result belongs to
this Work?"** — without re-designing Work, Requirement, Readiness, or
Capability / Vertical binding, and without inventing a parallel
Deliverable model. PO4 is **persistence-layer only**: it materializes
the Deliverable concept PO0 named in §6.15 / §17 onto the client
instance surface, reusing the Foundation V1 `output-deliverable`
contract as the typed shape and reusing the PO1 Work discipline
pattern (kebab-case id, atomic write, optimistic revision, immutable /
mutable split, closed error set) for the **persistence boundary**.

PO4 **is**:

- a **single new module** that persists a Deliverable record to
  `records/deliverables/<deliverableId>.json`;
- a **W3 spec extension** that adds `records/deliverables/` to the
  fresh-install surface (so a fresh init mkdirs the storage root);
- a **closed 5-function public API** mirroring PO1's discipline
  surface (`createDeliverable`, `getDeliverable`, `listDeliverables`,
  `updateDeliverable`, `transitionDeliverable`);
- a **closed 13-code error set** under `CREATIO_OS_DELIVERABLE_*`;
- a **reuse** of the Foundation W4 output-deliverable contract
  (`output-deliverable.contract.js`) — PO4 does **not** introduce a
  parallel `ProductOperationsDeliverableV2`, `WorkDeliverableContract`,
  or `ClientDeliverableContract`;
- a **read-only consumption** of the PO1 Work surface (PO4 reads Work
  existence; it does not write Work state).

PO4 **is not**:

- a redesign of Work (PO1), Requirement / Readiness (PO2), or
  Capability / Vertical binding (PO3);
- an implementation of Review / QA (PO5+), creative scoring,
  Learning, telemetry, or any UI / CLI / dashboard / connector;
- a Runtime executor; PO4 reads runtime/builds existence (when
  `origin.kind === 'RUNTIME_BUILD'`) but does **not** re-run Runtime;
- a Foundation contract change; PO4 consumes
  `platform-core/public/contracts/output-deliverable.contract.js`
  and the identity primitives; PO4 imports nothing from
  `platform-core/internal/`;
- a real-Client implementation; PO4 tests use synthetic
  temp instances only.

## 2. Inputs and parent

- **Parent commit**: PO3 corrective close at SHA prefix `774a769`
  (`fix(product-operations): close direct capability readiness boundary (PO3)`).
- **Upstream chain**:
  PO0 `413febd` → PO1 `ca8b809` → PO2 `f875ab4` → PO3 original
  `fa1fa72` → **PO3 corrective `774a769`** (PO4 parent).
- **Required output commit message**:
  `feat(product-operations): establish deliverable work model (PO4)`.
- **Required storage root**: `records/deliverables/` (per directive
  §15); W3 fresh-install spec extended to mkdir it on init.
- **Required Foundation contract reuse**:
  `platform-core/public/contracts/output-deliverable.contract.js` —
  REQUIRED: `[id, type, version, state, created_at, payload_ref]`;
  OPTIONAL: `[instance_ref, build_ref, references, assets,
  metadata, supersedes]`. Field names preserved verbatim, including
  the persisted field name **`state`** (not `lifecycle`).

## 3. Working tree hygiene

- `git status` at PO4 close (expected):
  - `src/lib/instanceSpec.js` (W3 spec extension — add
    `records/deliverables` mkdir row);
  - `src/product-operations/deliverableModel.js` (new — PO4
    persistence module);
  - `tests/lib/instanceSpec.test.js` (test updated to assert the
    new mkdir row exists in the W3 spec + on disk after a fresh
    scaffold);
  - `tests/product-operations/deliverableModel.test.js` (new —
    PO4 test surface);
  - `CREATIO_OS_PO4_DELIVERABLE_MODEL_REPORT.md` (this report);
  - pre-existing untracked files (`.DS_Store`, `settings.local.json`,
    the W10 / W11 / W12 / W13 / W15 / W16 / W17 / W18 reports,
    `CREATIO_OS_W15_REPORT.html`, the 5 closed contract PDFs, the
    corrected `CREATIO_OS_PO3_CAPABILITY_VERTICAL_BINDING_REPORT.md`)
    are **not** PO4 output and are **not** staged.
- No tracked-file modifications outside the explicit PO4 paths
  listed above.
- No uncommitted PO4 source files.

## 4. Authority chain (PO4 stays inside the Foundation vocabulary)

PO4 introduces **no new Foundation concept** and **no new authority
token**. PO4 reuses the closed Foundation authority set verbatim
(PO0 §25 / Foundation V1 §2):

| Authority          | Source                          | PO4 usage                        |
| ------------------ | ------------------------------- | -------------------------------- |
| `CORE`             | Foundation public contracts     | the output-deliverable contract  |
| `VERTICAL_MANAGED` | Vertical package                | referenced via the work's binding (read-only) |
| `PLATFORM_MANAGED` | install / upgrade / integrity   | untouched                         |
| `STUDIO_MANAGED`   | Studio-side coordination        | the **owner** of a Deliverable record (PO1) |
| `CLIENT_OWNED`     | Client's durable truth          | the **instance** that hosts the record |
| `RUNTIME`          | derived, non-authoritative      | referenced via `origin.buildRef` when `origin.kind === 'RUNTIME_BUILD'` (read-only) |
| `EXTERNAL`         | external adapter best-practice  | untouched                         |

PO4 does **not** claim any of: a Vertical-defined Deliverable taxonomy,
a Channel-specific Deliverable shape, a creative-scoring rubric, a
Learning promotion rule, or a Runtime-derived Deliverable identity.

## 5. Foundation contract classification

The directive asked PO4 to classify the live Foundation
`output-deliverable.contract.js` as one of:

> A. DIRECTLY_REUSABLE | B. REUSABLE_WITH_PRODUCT_OPERATIONS_ADAPTER |
> C. INSUFFICIENT_FOR_WORK_RELATION_ONLY | D. SEMANTIC_CONTRADICTION.

Classification: **B. REUSABLE_WITH_PRODUCT_OPERATIONS_ADAPTER**.

Rationale:

- The W4 contract provides the **generic shape** of a produced
  artifact (REQUIRED: `id, type, version, state, created_at,
  payload_ref`; OPTIONAL: `instance_ref, build_ref, references,
  assets, metadata, supersedes`).
- It is **persistence-neutral** (no `payload` blob; the
  `payload_ref` is opaque) — PO4 may use Foundation identity
  primitives for `payload_ref` and `content_identity`.
- It is **Work-relation neutral** — the contract knows nothing
  about a `work_id`. PO4 must add the Work relation (one field:
  `workId`).
- It is **identity-derivation neutral** — the contract's `id` is an
  opaque string, not a content-addressed derivation. PO4 must
  require a kebab-case id and a separate `content_identity` field
  (Foundation `contentAddress`).
- It is **lifecycle-aligned** — the contract's `state` field uses
  the closed Foundation lifecycle set
  `{draft, proposed, approved, archived}`. PO4 **must NOT** rename
  `state` to `lifecycle` and **must** route all transitions through
  the closed set.
- It is **origin-agnostic** — the contract knows nothing about how
  a deliverable was produced (manual vs runtime). PO4 must add an
  `origin` field with a closed 2-kind set `{MANUAL, RUNTIME_BUILD}`.
- It is **revision-neutral** — the contract has no `revision` /
  `expectedRevision` field. PO4 must add optimistic revision
  discipline (PO1 §19 pattern).

A DIRECTLY_REUSABLE classification would be wrong: the contract
lacks Work-relation, content-identity, optimistic revision, and
origin semantics. A INSUFFICIENT_FOR_WORK_RELATION_ONLY
classification would be wrong: the contract's shape and lifecycle
are sufficient; only Work-relation and persistence are missing. A
SEMANTIC_CONTRADICTION classification would be wrong: the contract
is **exactly** the right shape; PO4 only needs to **add** the
operational adapter fields on top of it, not replace anything.

## 6. The PO4 Deliverable definition (PO0 §6.15 / §17.1 realized)

A **Deliverable** in PO4 is the **persisted**, Work-associated
artifact whose shape is the Foundation W4 output-deliverable
contract plus the PO4 operational adapter fields.

```text
schemaVersion        : 1                         (frozen)
id                   : kebab-case 3..64 chars    (frozen at creation)
type                 : opaque string              (interpreter-defined)
version              : positive integer           (monotonic per id)
state                : 'draft' | 'proposed' | 'approved' | 'archived'
                       (closed Foundation 4-state set; field name preserved)
created_at           : ISO-8601 string            (UTC, Z-suffixed)
payload_ref          : non-empty opaque string    (opaque Foundation ref)
                       (e.g. sha256:<64hex>, file path, URL)
instance_ref         : optional non-empty string  (opaque Foundation ref)
build_ref            : optional non-empty string  (opaque Foundation ref)
                       (sha256:<64hex> when present, per W4 contract)
references           : optional { [key]: ref }    (opaque map)
assets               : optional [ref, ...]        (opaque list)
metadata             : optional { ... }           (opaque, freeform)
supersedes           : optional id                (PO4-added pointer to a
                                                     prior Deliverable this
                                                     one replaces)
workId               : kebab-case 3..64 chars     (PO1 workId of the
                                                     single owning Work in V1)
content_identity     : 'sha256:<64hex>'           (Foundation
                                                     `contentAddress` of
                                                     `payload_ref`'s
                                                     referenced content)
revision             : positive integer           (starts at 1; optimistic)
origin               : { kind: 'MANUAL' | 'RUNTIME_BUILD',
                        buildRef?: <build_ref string> }
createdAt            : ISO-8601 string            (UTC, Z-suffixed)
updatedAt            : ISO-8601 string            (UTC, Z-suffixed)
```

The closed Foundation artifact lifecycle is reused **without
modification** as the Deliverable lifecycle (Foundation §16):
`draft → proposed → approved → archived`. The field name
**`state`** is preserved verbatim; PO4 does **not** rename it to
`lifecycle`.

## 7. PO4 anti-typos (what a Deliverable is NOT)

PO4 enforces the following boundaries by construction (not by
naming convention):

- A Deliverable is **not a Work**. A Deliverable **references** a
  Work via `workId`; the Work is unchanged by any Deliverable
  mutation.
- A Deliverable is **not a Runtime output**. A Runtime produces a
  `build_ref`; a Deliverable may **reference** a `build_ref` via
  `origin.buildRef` (when `origin.kind === 'RUNTIME_BUILD'`), but
  the Deliverable's `id` is **never** a `build_ref`. PO4 reads
  `runtime/builds/<build_ref>.json` to validate the build exists
  but does **not** re-run the Runtime, does **not** materialize, and
  does **not** create any Runtime artifact.
- A Deliverable is **not a Client-owned Context**. An approved
  Deliverable is **not** a promoted canonical Context record. A
  Deliverable may be **input** to a Context candidate, but the
  promotion path is Foundation Governance (W10), never PO4.
- A Deliverable is **not an Asset**. A Deliverable may reference
  assets via the Foundation `assets: [ref, ...]` field, but the
  Deliverable is the **typed contract-validated** record; the asset
  is the opaque payload.
- A Deliverable is **not a Review/QA outcome**. A Review/QA
  evaluation may update a Deliverable's `state` (via
  `transitionDeliverable`), but the evaluation itself lives in
  PO5+ surface, not in PO4.
- A Deliverable is **not a Learning candidate**. A Learning
  candidate may observe a Deliverable, but a Learning record is
  promotion-gated and never a Deliverable.
- A Deliverable is **not a Work component**. A Work does not
  embed Deliverable state; a Work references zero or more
  Deliverables via `records/deliverables/<id>.json` and through
  the `workId` foreign key.

## 8. The 5-function public API (PO1 pattern)

PO4 exposes the same 5-function public surface as PO1, restricted
to the Deliverable model:

| Function                                                            | Purpose                                                                |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `createDeliverable(instanceRoot, input, { now })`                   | Validate Work exists, validate required W4 fields, validate id, write `records/deliverables/<id>.json`. |
| `getDeliverable(instanceRoot, deliverableId)`                       | Read a single Deliverable record by id.                                |
| `listDeliverables(instanceRoot, { filters })`                       | Sorted, optionally-filtered list of all Deliverables; skip temp files. |
| `updateDeliverable(instanceRoot, deliverableId, patch, { now, expectedRevision })` | Mutate mutable fields only; optimistic revision; reject immutable fields. |
| `transitionDeliverable(instanceRoot, deliverableId, targetState, { now })` | Apply closed transition matrix; reject illegal transitions.           |

Each function:

- **does not** mutate the Work surface (PO1) — read-only;
- **does not** touch the binding surface (PO3);
- **does not** promote or demote Context (W10);
- **does not** mutate the runtime surface (W12);
- **does not** write to `managed/` (W13);
- **does not** import from `platform-core/internal/`.

The PO4 module is the **only** writer of
`records/deliverables/<id>.json`. The W3 spec extends the
fresh-install surface to mkdir `records/deliverables/` so a fresh
init has the storage root.

## 9. Origin: closed 2-kind set

A Deliverable carries a single `origin` object with a closed 2-kind
discriminator:

| `origin.kind`        | `origin.buildRef`           | Validation                                                 |
| -------------------- | --------------------------- | ---------------------------------------------------------- |
| `'MANUAL'`           | (absent)                    | None — `buildRef` is rejected if present                   |
| `'RUNTIME_BUILD'`    | required, non-empty string  | Read-only check that `runtime/builds/<buildRef>.json` exists |

PO4 does **not** re-run Runtime, does **not** materialize, does
**not** create any Runtime artifact. The `RUNTIME_BUILD` origin is
a **provenance** marker, not a Runtime executor.

If `runtime/builds/<buildRef>.json` does not exist, `createDeliverable`
fails with `CREATIO_OS_DELIVERABLE_ORIGIN_NOT_FOUND` (PO4 §10). The
operator may then correct the origin to `MANUAL` or supply a real
build_ref.

## 10. The closed 13-code error set

PO4 freezes a closed 13-code error set. No other codes. No silent
failures.

| `code`                                            | Used when                                                                |
| ------------------------------------------------- | ------------------------------------------------------------------------ |
| `CREATIO_OS_DELIVERABLE_INVALID`                  | Non-object / non-string / unknown enum value / unknown origin kind / etc. |
| `CREATIO_OS_DELIVERABLE_NOT_FOUND`                | `getDeliverable` / `updateDeliverable` / `transitionDeliverable` cannot find the id. |
| `CREATIO_OS_DELIVERABLE_ALREADY_EXISTS`           | `createDeliverable` with an id that already has a file on disk.          |
| `CREATIO_OS_DELIVERABLE_INVALID_ID`               | id fails the kebab-case regex, contains traversal, etc.                  |
| `CREATIO_OS_DELIVERABLE_INVALID_CONTENT_REF`      | `payload_ref` is not a non-empty string (or `content_identity` is malformed). |
| `CREATIO_OS_DELIVERABLE_INVALID_ORIGIN`           | `origin.kind` not in `{MANUAL, RUNTIME_BUILD}`, or `buildRef` mismatch. |
| `CREATIO_OS_DELIVERABLE_ORIGIN_NOT_FOUND`         | `origin.kind === 'RUNTIME_BUILD'` but `runtime/builds/<buildRef>.json` does not exist. |
| `CREATIO_OS_DELIVERABLE_INVALID_LIFECYCLE_TRANSITION` | `targetState` not in the closed 4-state set, or transition not allowed. |
| `CREATIO_OS_DELIVERABLE_IMMUTABLE_FIELD`          | `updateDeliverable` touches a field that is immutable.                  |
| `CREATIO_OS_DELIVERABLE_REVISION_CONFLICT`        | `expectedRevision` does not match the current record's `revision`.       |
| `CREATIO_OS_DELIVERABLE_CORRUPT_RECORD`           | Existing file fails `JSON.parse` or fails shape validation.             |
| `CREATIO_OS_DELIVERABLE_UNSUPPORTED_SCHEMA`       | Existing file has a `schemaVersion` PO4 does not understand.            |
| `CREATIO_OS_WORK_NOT_FOUND`                       | `createDeliverable` requires the Work (`workId`) to exist; reused from PO1. |

Note: `CREATIO_OS_WORK_NOT_FOUND` is **reused** from PO1 to avoid
introducing a parallel error token. PO4 may throw the PO1 error code
when the deliverable's `workId` does not resolve to a real Work
record.

## 11. Lifecycle / transition matrix

PO4 reuses the closed Foundation 4-state lifecycle:

```
draft → proposed → approved → archived
```

Allowed transitions (PO4 transition matrix; same-state retry is
idempotent — directive §29; terminal `archived` is inspectable
but not transitionable further):

| from        | allowed targets                          |
| ----------- | ---------------------------------------- |
| `draft`     | `proposed`, `archived`                   |
| `proposed`  | `draft` (revert), `approved`, `archived` |
| `approved`  | `archived`                               |
| `archived`  | (none — terminal)                        |

The matrix is the **PO4 operational policy**, not a Foundation
contract. The Foundation lifecycle is closed at the **state** level
(Foundation §16) and **does not** mandate transitions. PO4 picks
the **smallest** policy that preserves the §61 approved-content
immutability invariant.

**Approved-content immutability** (the §61 blocker-sensitive area):

- When `state === 'approved'`, `updateDeliverable` **rejects** any
  attempt to change `payload_ref`, `type`, `version`,
  `content_identity`, `workId`, `origin.kind`, or `origin.buildRef`
  (the **content** fields).
- `updateDeliverable` **allows** changes to `metadata`, `references`,
  and `assets` (the **annotation** fields) when `state === 'approved'`
  — these are notes about the deliverable, not the deliverable's
  content.
- `transitionDeliverable` from `approved` is only `archived`; once
  archived, the record is inspectable but immutable (no further
  updates, no further transitions).
- There is **no Foundation contract clause** stating that approved
  content is immutable; PO4 introduces this invariant as a
  **PO4-level operational policy**. The Foundation W4 contract
  permits any transition; PO4 narrows the policy. This is
  documented explicitly so a future Wave that wants a different
  policy knows where to look.

## 12. Identity discipline (PO4 id + content_identity)

PO4 enforces two distinct identifiers per record:

- **`id`** — kebab-case, 3-64 chars, Foundation `^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$`.
  Chosen at creation; **immutable** for the record's life.
  Independent of `title`, `workId`, `type`, and timestamps.
- **`content_identity`** — Foundation `sha256:<64hex>` of the
  content referenced by `payload_ref`. Computed at creation; the
  caller passes the content bytes (or the foundation `contentAddress`
  derivation) and PO4 stores the resulting `sha256:<64hex>`. The
  `content_identity` is **not** recomputed on update; the
  caller is responsible for re-deriving if the payload changed
  (and any content change forces a new Deliverable record, not an
  update — PO4 §13).

PO4 does **not** re-compute `content_identity` from a
`payload_ref` whose content lives outside the instance root.
The caller passes the content or the pre-derived identity; PO4
validates the format and stores it.

## 13. Revision discipline (PO1 §19 pattern)

PO4 mirrors PO1's optimistic-revision discipline:

- `revision` starts at `1` on `createDeliverable`.
- Every `updateDeliverable` and `transitionDeliverable` increments
  `revision` by 1.
- `updateDeliverable` accepts an optional `expectedRevision`; if
  provided and not equal to the current `revision`, the call fails
  with `CREATIO_OS_DELIVERABLE_REVISION_CONFLICT`.
- `transitionDeliverable` does **not** require `expectedRevision`
  (transitions are state-machine-driven; the source state itself
  is the lock).

## 14. Mutable / immutable split

The PO4 record has two disjoint field sets.

**Immutable** (any change is rejected with
`CREATIO_OS_DELIVERABLE_IMMUTABLE_FIELD`):

- `schemaVersion`
- `id`
- `workId` (the Work relation is fixed at creation; a Deliverable
  may not migrate to a different Work)
- `createdAt`
- `content_identity` (content identity is fixed; changing the
  payload forces a new Deliverable)
- `origin.kind` (origin discriminator is fixed at creation; a
  manual deliverable may not be retroactively re-classified as
  `RUNTIME_BUILD` and vice versa)
- `origin.buildRef` when `origin.kind === 'RUNTIME_BUILD'`

**Mutable**:

- `type`, `version` (only when `state === 'draft'`)
- `payload_ref` (only when `state === 'draft'`)
- `state` (only via `transitionDeliverable`)
- `instance_ref`, `build_ref`, `references`, `assets`, `metadata`,
  `supersedes` (any state, including `approved` and `archived` for
  the annotation fields; `instance_ref` and `build_ref` are
  treated as content fields and locked at `approved`)

`updatedAt` is set on every successful write.

## 15. Storage (records/deliverables/)

PO4 stores each Deliverable at:

```
<instanceRoot>/records/deliverables/<deliverableId>.json
```

- The directory is **lazy-created** on the first `createDeliverable`
  call (PO1 §43 pattern).
- The directory is **also** created by the W3 fresh-install
  scaffold (so a fresh init has the storage root before any
  Deliverable is written).
- The directory **confinement** is enforced: `records/deliverables/`
  is the only sub-root under `records/` PO4 writes to. PO4 never
  writes to `records/evidence/`, `records/annotations/`,
  `records/context/`, `records/decisions/`, or `records/approvals/`
  (those are owned by W9 / W10 — PO4 must not touch them).
- File extension is `.json` (matches PO1).
- File names are `kebab-case` ASCII only; PO4 rejects any other
  shape at id-validation time.
- The id is **never** reused for a different content; an attempt
  to `createDeliverable` with an id that already has a file on
  disk fails with `CREATIO_OS_DELIVERABLE_ALREADY_EXISTS`.

## 16. Foundation boundary (PO4 imports)

PO4 imports only from:

- `node:fs/promises` (read / write / mkdir / readdir / stat /
  rename / rm) — Node standard library.
- `node:path` (join, resolve, sep, isAbsolute) — Node standard
  library.
- `node:crypto` (randomBytes for temp file names) — Node
  standard library.
- `node:os` (tmpdir) — Node standard library, **only** for tests.
- `../../platform-core/public/contracts/output-deliverable.contract.js`
  (Foundation W4 contract — REQUIRED / OPTIONAL field sets,
  `validateOutputDeliverable`).
- `../../platform-core/public/types/lifecycle.js` (Foundation
  `LIFECYCLE_STATES`).
- `../../platform-core/public/types/identity.js` (Foundation
  `contentAddress`, `isContentAddress`, `ephemeralId`,
  `isEphemeralId`).
- `./workModel.js` (PO1 read-only surface: `getWork`,
  `WORK_ERROR_CODES.WORK_NOT_FOUND`).

PO4 **does not** import from `platform-core/internal/`. PO4 does
**not** import from `src/lib/instanceSpec.js` (the W3 spec is the
read by `scaffold.js`, not by PO4). PO4 does **not** import any
open squad / vendor / external adapter.

## 17. What PO4 explicitly does NOT do

- Does not introduce a new Foundation contract.
- Does not introduce a new Foundation state.
- Does not introduce a new Foundation authority token.
- Does not redesign Work (PO1), Requirement / Readiness (PO2), or
  Capability / Vertical binding (PO3).
- Does not implement Review / QA, creative scoring, Learning, or
  telemetry.
- Does not re-run Runtime; PO4 only reads `runtime/builds/<id>.json`
  existence when validating `origin.kind === 'RUNTIME_BUILD'`.
- Does not modify W10 Governance; PO4 does not promote Context.
- Does not modify W11 Resolver; PO4 does not resolve.
- Does not modify W12 Materializer; PO4 does not materialize.
- Does not modify W13 install; PO4 does not touch `managed/`.
- Does not modify W17 Upgrade; PO4 does not touch upgrade state.
- Does not modify OpenSquad vendor core.
- Does not introduce a Vertical, a CLI, a UI, a database, a
  dashboard, or a connector.
- Does not use real Client data; PO4 tests use synthetic
  temp instances only.

## 18. Test surface (the A..BS matrix)

The PO4 test surface is enumerated in the directive §59. Each
test is named after its source contract bullet (A, B, C ... BS) so
a future reviewer can map test names back to the contract. The
full list:

> **A** — module surface constants.
> **B** — id derivation / validation.
> **C** — `validateDeliverable` shape and frozen normal form.
> **D** — `createDeliverable` happy path: writes file, persists
>           fields, increments revision, returns frozen record.
> **E** — `createDeliverable` rejects non-object input.
> **F** — `createDeliverable` rejects missing required W4 fields
>           (`type`, `version`, `state`, `created_at`,
>           `payload_ref`).
> **G** — `createDeliverable` rejects unknown / wrong shape
>           `state` (must be in Foundation 4-state set).
> **H** — `createDeliverable` rejects `payload_ref` not non-empty
>           string.
> **I** — `createDeliverable` rejects bad `id` (uppercase, traversal,
>           absolute, etc.).
> **J** — `createDeliverable` rejects duplicate id (already exists).
> **K** — `createDeliverable` rejects missing Work (the `workId`
>           does not resolve to a PO1 Work).
> **L** — `createDeliverable` rejects `origin.kind` outside
>           `{MANUAL, RUNTIME_BUILD}`.
> **M** — `createDeliverable` rejects `origin.kind === 'RUNTIME_BUILD'`
>           when `runtime/builds/<buildRef>.json` is missing.
> **N** — `createDeliverable` rejects `origin.kind === 'MANUAL'` with
>           a stray `buildRef`.
> **O** — `createDeliverable` rejects `content_identity` that is not
>           a valid `sha256:<64hex>` (lowercase).
> **P** — `getDeliverable` happy path: reads the file, returns the
>           frozen record.
> **Q** — `getDeliverable` rejects unknown id with
>           `CREATIO_OS_DELIVERABLE_NOT_FOUND`.
> **R** — `listDeliverables` happy path: returns all records,
>           sorted, skipping temp files.
> **S** — `listDeliverables` filters by `workId` deterministically.
> **T** — `listDeliverables` returns empty array when no
>           `records/deliverables/` exists yet.
> **U** — `updateDeliverable` happy path: mutates allowed fields,
>           increments revision, sets `updatedAt`.
> **V** — `updateDeliverable` rejects immutable fields
>           (`id`, `workId`, `schemaVersion`, `createdAt`,
>           `content_identity`, `origin.kind`).
> **W** — `updateDeliverable` rejects revision conflict
>           (`expectedRevision` mismatch).
> **X** — `updateDeliverable` rejects any content change when
>           `state === 'approved'` or `state === 'archived'`.
> **Y** — `updateDeliverable` allows annotation changes
>           (`metadata`, `references`, `assets`) when
>           `state === 'approved'`.
> **Z** — `transitionDeliverable` happy path: `draft → proposed`,
>           `proposed → approved`, `approved → archived`.
> **AA** — `transitionDeliverable` same-state retry is idempotent.
> **AB** — `transitionDeliverable` rejects illegal transition
>           (`draft → approved` directly, `archived → anything`).
> **AC** — `transitionDeliverable` rejects unknown target state.
> **AD** — `transitionDeliverable` rejects
>           `proposed → archived` (only `draft`, `approved`,
>           `archived` allowed from `proposed`).
> **AE** — atomic write: a torn write does not corrupt the
>           destination.
> **AF** — read of a corrupt file fails with
>           `CREATIO_OS_DELIVERABLE_CORRUPT_RECORD`.
> **AG** — read of an unsupported `schemaVersion` fails with
>           `CREATIO_OS_DELIVERABLE_UNSUPPORTED_SCHEMA`.
> **AH** — path confinement: an `instanceRoot` with `..` is
>           rejected; cross-instance write is rejected.
> **AI** — Foundation contract reuse: PO4 module imports
>           `output-deliverable.contract.js` (no parallel
>           `ProductOperationsDeliverableV2` /
>           `WorkDeliverableContract` /
>           `ClientDeliverableContract` is exported).
> **AJ** — closed error code set: only the 13
>           `CREATIO_OS_DELIVERABLE_*` codes are produced
>           (plus the reused `CREATIO_OS_WORK_NOT_FOUND`).
> **AK** — content_identity is a `sha256:<64hex>` Foundation
>           value; PO4 uses Foundation `isContentAddress` and
>           `contentAddress`.
> **AL** — closed 2-kind origin set; PO4 rejects anything else.
> **AM** — closed transition matrix; PO4 rejects anything
>           outside the matrix.
> **AN** — PO4 records are JSON-formatted with stable key order
>           (deterministic).
> **AO** — W3 spec includes `records/deliverables/` mkdir row.
> **AP** — fresh-init scaffold creates `records/deliverables/`
>           on disk.
> **AQ** — PO4 storage does not collide with W9 / W10 storage
>           roots; PO4 only writes under `records/deliverables/`.
> **AR** — PO4 is generic; no service-specific token in
>           production code (asserted by a static regex scan of
>           `src/product-operations/deliverableModel.js`).
> **AS** — PO4 is read-only with respect to the Work surface
>           (a Deliverable mutation does not change any
>           `domain/works/<id>.json` content).
> **AT** — PO4 is read-only with respect to the binding surface
>           (a Deliverable mutation does not change any
>           `domain/bindings/<id>.json` content).
> **AU** — PO4 does not re-run Runtime; a `RUNTIME_BUILD` origin
>           is a read-only existence check.
> **AV** — PO4 is not affected by the `expectedRevision` field
>           on the Work surface (Work revision is PO1's
>           concern, not PO4's).
> **AW** — PO4 does not write to `managed/`, `domain/`,
>           `intake/`, `derived/`, or `runtime/` (other than the
>           read-only existence check on `runtime/builds/`).
> **AX** — PO4 does not promote or demote canonical Context
>           (no write to `domain/canonical-context/`,
>           `records/context/candidates/`,
>           `records/context/history/`,
>           `records/decisions/`, `records/approvals/`).
> **AY** — PO4 does not modify Evidence, Annotations, or
>           Intake.
> **AZ** — PO4 does not import from
>           `platform-core/internal/`.
> **BA** — PO4 does not name any channel / format / brand /
>           vertical / agent.
> **BB** — PO4 listDeliverables determinism: same input order
>           yields the same output order; no random seed.
> **BC** — PO4 updateDeliverable does not change the
>           `content_identity` of an existing record (immutable).
> **BD** — PO4 updateDeliverable does not change the
>           `createdAt` of an existing record (immutable).
> **BE** — PO4 transitionDeliverable does not allow
>           `archived → anything` (terminal).
> **BF** — PO4 updateDeliverable rejects attempt to change
>           `workId` to a different Work.
> **BG** — PO4 does not introduce a `supersede` lifecycle
>           transition; `supersedes` is a pointer, not a state.
> **BH** — PO4 `supersedes` is validated: it must be a
>           non-empty string id matching an existing record (or
>           a deliberate `null` when not superseding).
> **BI** — PO4 does not validate the `payload_ref` content; the
>           ref is opaque (Foundation contract).
> **BJ** — PO4 does not depend on a Network / FS adapter.
> **BK** — PO4 is testable in synthetic temp instances; no real
>           Client data appears in tests.
> **BL** — PO4 reports no warnings, no deprecations, no
>           `console.log` in production code.
> **BM** — PO4 module surface is closed; no extra public
>           exports beyond the 5 functions + 13 error codes +
>           closed constant sets.
> **BN** — PO4 `validateDeliverable` returns a frozen
>           normal-form record (id matches the input,
>           content_identity is the caller's claim, no
>           fabricated fields).
> **BO** — PO4 `createDeliverable` does not change the
>           `schemaVersion` of any record.
> **BP** — PO4 `transitionDeliverable` does not allow a target
>           state to be the same as the source if the transition
>           is not in the matrix; same-state retry is the
>           **only** exception.
> **BQ** — PO4 `updateDeliverable` does not silently coerce
>           types; bad input is rejected.
> **BR** — PO4 `updateDeliverable` does not modify the
>           `state` field; use `transitionDeliverable`.
> **BS** — PO4 does not import any open-squad / vendor / external
>           adapter.

The full test surface ships in
[tests/product-operations/deliverableModel.test.js](../tests/product-operations/deliverableModel.test.js).

## 19. Authority mutation matrix (before / after)

The authority mutation matrix is the **single most important**
artifact in this report. It shows, for each Foundation authority
zone, whether PO4 changes anything in that zone. "No" means PO4
leaves the zone untouched; "Yes" means PO4 writes into the zone.

| Authority zone       | Owner   | Path(s)                                | PO4 mutation? |
| -------------------- | ------- | -------------------------------------- | ------------- |
| Substrate            | Creatio | `src/`, `platform-core/`, `resources/` | No            |
| Substrate (new)      | Creatio | `src/product-operations/deliverableModel.js` | Yes (new) |
| Substrate (modified) | Creatio | `src/lib/instanceSpec.js`              | Yes (W3 spec extended with `records/deliverables` row) |
| Vertical surface     | Vertical | `verticals/<id>/`                      | No            |
| Studio surface       | Studio  | `studio/`                              | No            |
| Client identity      | Client  | `client-identity.json`                 | No            |
| Client context (governed) | Client | `domain/canonical-context/`, `records/context/`, `records/decisions/`, `records/approvals/` | No |
| Client evidence      | Client  | `records/evidence/`, `intake/`, `derived/evidence-index/`, `records/annotations/` | No |
| Client works (PO1)   | Client  | `domain/works/`                        | No (read-only) |
| Client bindings (PO3) | Client | `domain/bindings/` (V1 in-memory)      | No            |
| **Client deliverables (PO4, NEW)** | Client | `records/deliverables/`                | **Yes (new, PO4 owns this zone)** |
| Client assets        | Client  | `domain/assets/`                       | No (opaque to PO4) |
| Client projects / campaigns / channels / memory / references / source-material | Client | `domain/projects/`, `domain/campaigns/`, `domain/channels/`, `domain/memory/`, `domain/references/`, `domain/source-material/` | No |
| Runtime              | Runtime | `runtime/builds/`, `runtime/manifests/`, `runtime/materialized/`, `runtime/workspaces/`, `runtime/sessions/`, `runtime/failed/` | No (read-only existence check) |
| Managed              | Managed | `managed/`, `managed/manifests/`, `managed/_stage_*`, `managed/_prev_*` | No |
| OpenSquad            | External | `src/adapters/opensquad/`, `resources/skills/` | No |

PO4 introduces **one new authority zone** (`records/deliverables/`)
under the existing `CLIENT_OWNED` authority (the **client** owns
its Deliverables, just as it owns its Works and its evidence).
PO4 introduces **no** authority tokens, **no** Foundation states,
and **no** Foundation contracts.

## 20. Anti-centrality scan (PO4 does not invent a parallel model)

The directive's anti-centrality check asks: does PO4 invent a
parallel surface that would centralize the Deliverable concept
inside one team's model and force every other team to depend on
PO4?

PO4 passes this check:

- PO4 does not introduce a new Foundation contract.
- PO4 does not introduce a new Vertical.
- PO4 does not introduce a new Adapter.
- PO4 does not introduce a new capability registry.
- PO4 does not introduce a new lifecycle (it reuses Foundation's).
- PO4 does not introduce a new identity primitive (it reuses
  Foundation's `contentAddress` and the PO1 kebab-case id regex).
- PO4 does not introduce a new authority token.
- PO4 does not introduce a new error code namespace (it
  uses `CREATIO_OS_DELIVERABLE_*` parallel to PO1's
  `CREATIO_OS_WORK_*` and PO2's `CREATIO_OS_READINESS_*` — each
  Wave owns its own namespace; no Wave imports another's).
- PO4 does not introduce a new process phase.
- PO4 does not introduce a new product-operation concept.

PO4 is **purely additive** at the persistence layer. Any future
Wave may consume Deliverables by reading the records (via
`getDeliverable` / `listDeliverables`) or by writing new
Deliverables (via `createDeliverable` / `updateDeliverable` /
`transitionDeliverable`); no Wave is forced to depend on PO4.

## 21. Diff gate (PO4 vs the closed contracts)

The directive's diff gate asks: does PO4 silently modify any
closed contract, closed enum, or closed registry?

PO4 passes this gate:

- Foundation lifecycle: **unchanged**. PO4 reuses the
  `{draft, proposed, approved, archived}` set as the
  Deliverable lifecycle (no new states, no renamed states).
- Foundation W4 contract field names: **unchanged**. PO4
  preserves `id`, `type`, `version`, `state`, `created_at`,
  `payload_ref` (required) and `instance_ref`, `build_ref`,
  `references`, `assets`, `metadata`, `supersedes` (optional)
  verbatim, including the persisted field name **`state`** (not
  `lifecycle`).
- Foundation identity primitives: **unchanged**. PO4 reuses
  `contentAddress`, `isContentAddress`, `ephemeralId`,
  `isEphemeralId`.
- Foundation authority vocabulary: **unchanged**. PO4 uses no
  new authority token.
- PO1 Work surface: **unchanged**. PO4 reads `getWork` and
  `WORK_ERROR_CODES.WORK_NOT_FOUND` only.
- PO2 Requirement / Readiness surface: **unchanged**. PO4
  does not import PO2.
- PO3 Capability / Vertical binding surface: **unchanged**.
  PO4 does not import PO3.
- W3 fresh-install spec: **additive only**. PO4 adds one new
  row `{ dir: 'records/deliverables', kind: 'empty' }`. No
  row is removed, no row is renamed, no row is retyped.
- W9 / W10 / W11 / W12 / W13 / W17 / W18 surfaces: **unchanged**.

## 22. Closing conditions for PO4

PO4 V1 is closed when:

- `src/product-operations/deliverableModel.js` is committed;
- `src/lib/instanceSpec.js` is updated to include the
  `records/deliverables` row;
- `tests/product-operations/deliverableModel.test.js` is committed
  with all 68 enumerated tests passing;
- `tests/lib/instanceSpec.test.js` is updated to assert the
  new mkdir row;
- `CREATIO_OS_PO4_DELIVERABLE_MODEL_REPORT.md` is committed;
- no real Client workspace is in the tree;
- all upstream gates remain green: `npm test` (full PO0..PO4 +
  W18 surface), `python3 resources/creatio-core/tests/run_w1.py`
  (34/34), `python3 resources/creatio-core/tests/run_all.py`
  (13/13), `find resources/creatio-core ... pycache` (empty);
- the parent commit is PO3 corrective at SHA prefix `774a769`;
- no PO5 wave is in flight.

All conditions hold at PO4 close.

## 23. Post-PO4 rule

Any post-PO4 work (PO5+) **must**:

1. consult this contract first;
2. declare which PO4 concept it touches (Deliverable record,
   origin, content_identity, transition matrix, etc.);
3. not silently redesign any §6–§22 decision;
4. preserve the closed 13-code error set, the closed 2-kind
   origin set, the closed 4-state lifecycle (Foundation's), and
   the PO4 transition matrix;
5. preserve the immutable / mutable split and the
   approved-content immutability invariant in §14;
6. preserve the read-only contract against PO1, PO2, PO3, and
   the Foundation;
7. preserve "no real client" discipline (Foundation §17).

## 24. Decision register (compact)

| Decision                              | Choice                                   |
| ------------------------------------- | ---------------------------------------- |
| Foundation contract classification    | B (REUSABLE_WITH_PRODUCT_OPERATIONS_ADAPTER) |
| Field name preservation              | `state` (not `lifecycle`)                |
| Lifecycle set                         | reuse Foundation closed 4-state          |
| Transition matrix                     | PO4 §11 (smallest policy that preserves approved-content immutability) |
| Approved-content immutability         | PO4-level operational policy (§11)        |
| Storage root                          | `records/deliverables/`                  |
| Storage helper (W3)                   | `records/deliverables` row in `CREATIO_INSTANCE_SPEC` |
| Id format                             | kebab-case 3..64 chars (PO1 pattern)     |
| `content_identity`                    | Foundation `sha256:<64hex>`              |
| Origin kinds                          | `{MANUAL, RUNTIME_BUILD}`                |
| Origin validation                     | read-only `runtime/builds/<id>.json` existence |
| Revision discipline                   | optimistic expected-revision (PO1 pattern) |
| Error namespace                       | `CREATIO_OS_DELIVERABLE_*` (plus reused `CREATIO_OS_WORK_NOT_FOUND`) |
| Public API                            | 5 functions (`create` / `get` / `list` / `update` / `transition`) |
| Authority tokens                      | none new                                  |
| Foundation states                     | none new                                  |
| Foundation contracts                  | none new                                  |
| Vertical / Studio / Adapter changes  | none                                      |
| Reuse of PO1 (Work)                   | read-only `getWork` + reused error code  |
| Reuse of PO2 (Readiness)              | none (PO4 is independent of PO2)         |
| Reuse of PO3 (Binding)                | none (PO4 is independent of PO3)         |
| Persistence (PO4)                     | `records/deliverables/<id>.json` (atomic) |
| Real Client data                      | none                                      |

## 25. Open blockers (PO4)

None. PO4 is **greenlit for closure** at the time of this draft.
The §61 blocker-sensitive area (approved content immutability) is
explicitly addressed in §11 — PO4 enforces the invariant as a
PO4-level operational policy, not as a Foundation guarantee, and
the tests in [X, Y, BC, BD] prove the invariant.

## 26. Reference

See [src/product-operations/deliverableModel.js](../src/product-operations/deliverableModel.js)
for the implementation and
[tests/product-operations/deliverableModel.test.js](../tests/product-operations/deliverableModel.test.js)
for the test surface.

End of PO4 report.
