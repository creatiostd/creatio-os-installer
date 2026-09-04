# CREATIO OS — V1-C2A PO4 REVISION CONTRACT RECONCILIATION

> Post-V1 corrective **DIAGNOSTIC ONLY**. The CRU1-F1 operator-authorized
> bounded revision correctly STOPPED with `PO4_REVISION_PRESERVATION_DEFECT`
> because the supported PO4 operation cannot create a "revision 2 with new
> content_identity". This report classifies that defect against the closed
> PO4 / PO5 / Foundation V1 contracts, source-proven by line citations
> and tests, without implementing, modifying, or extending any code.
>
> Expected source HEAD: `6185dc7a8eb2e7af3dcd5a98844d930f9db72153`
> Frozen pilot checkpoint: `1b7cdf81b96814a5cb0866b873dabb9c1f35bee5`
> Pilot CRU1 deliverable (rev1, draft): `docol-public-brand-audit-9d6904e5`
> content_identity: `sha256:1644eeeb50fea0e0d1f1f6b468ec663c3d3041e29485215e2ddccb6eb07fab4e`
>
> Parent PO4: [CREATIO_OS_PO4_DELIVERABLE_MODEL_REPORT.md](CREATIO_OS_PO4_DELIVERABLE_MODEL_REPORT.md)
> Parent PO5: [CREATIO_OS_PO5_REVIEW_QA_REPORT.md](CREATIO_OS_PO5_REVIEW_QA_REPORT.md)
> Parent Product Operations: [CREATIO_OS_PRODUCT_OPERATIONS_V1.md](CREATIO_OS_PRODUCT_OPERATIONS_V1.md)
> Parent Foundation: [CREATIO_OS_FOUNDATION_V1.md](CREATIO_OS_FOUNDATION_V1.md)
>
> Companion JSON:
> [CREATIO_OS_V1_C2A_PO4_REVISION_CONTRACT_RECONCILIATION.json](CREATIO_OS_V1_C2A_PO4_REVISION_CONTRACT_RECONCILIATION.json)

---

## 0. Constraints (verbatim)

- DIAGNOSTIC ONLY.
- DO NOT IMPLEMENT.
- DO NOT MODIFY PRODUCTION SOURCE.
- DO NOT MODIFY TESTS.
- DO NOT MODIFY PILOT.
- DO NOT PUSH.

---

## 1. Baseline verification

| Check                | Expected                                                                | Actual                                                                  | Pass |
| -------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---- |
| Source HEAD          | `6185dc7a8eb2e7af3dcd5a98844d930f9db72153`                              | `6185dc7a8eb2e7af3dcd5a98844d930f9db72153`                              | PASS |
| Source branch        | `main`                                                                  | `main`                                                                  | PASS |
| Pilot HEAD (frozen)  | `1b7cdf81b96814a5cb0866b873dabb9c1f35bee5`                              | `1b7cdf81b96814a5cb0866b873dabb9c1f35bee5`                              | PASS |
| Pilot last commit    | `docs(pilot): record CRU1-F1 revision preservation stop`               | `docs(pilot): record CRU1-F1 revision preservation stop`               | PASS |
| Pilot working tree   | clean (CRU1-F1 STOP bookkeeping committed; no un-pushed F1 mutations)   | clean                                                                   | PASS |
| Source working tree  | diagnostic-only; pre-existing untracked reports not part of this commit | pre-existing untracked items listed in §1.1                             | N/A  |

### 1.1 Pre-existing untracked items at Product Source root (NOT this commit's content)

`.DS_Store`, `CREATIO_OS_V1_C1_1_SOURCE_FINAL_REPORT.json`,
`CREATIO_OS_W10_FINAL_AUTHORITY_REPORT.md`, `CREATIO_OS_W10_REPORT.md`,
`CREATIO_OS_W11_FINAL_INTEGRITY_REPORT.md`, `CREATIO_OS_W11_REPORT.md`,
`CREATIO_OS_W12_REPORT.md`, `CREATIO_OS_W13_REPORT.md`,
`CREATIO_OS_W15_REPORT.html`, `settings.local.json`.

These are pre-existing and out of scope for this V1-C2A commit.

### 1.2 CRU1-F1 pilot deliverables (untouched by this report)

- `CRU1_F1_BOUNDED_REVISION_REPORT.md` (271 lines)
- `CREATIO_OS_CRU1_F1_BOUNDED_REVISION_REPORT.json` (239 lines)
- Pilot `records/deliverables/docol-public-brand-audit-9d6904e5.json`
  - `revision: 1`, `state: draft`, `content_identity: sha256:1644eeeb...`
  - `supersedes: null`, no `superseded_by` field
- Pilot `records/reviews/cru1-e-docol-public-brand-audit-review.json`
  - `outcome: ACCEPT`, `targetRevision: 1`, `targetContentIdentity: sha256:1644eeeb...`
- Pilot `records/qa/cru1-e-docol-public-brand-audit-qa.json`
  - `aggregate: FAIL`, `targetRevision: 1`, `targetContentIdentity: sha256:1644eeeb...`,
    `failedCheck: frontmatter-valid`, `missing: [audit.evidenceCorpusRef, deliverable.createdAt, deliverable.updatedAt]`

---

## 2. PO4 closed contract — reconstruction

Read authoritatively from `src/product-operations/deliverableModel.js`,
`tests/product-operations/deliverableModel.test.js`, and
`CREATIO_OS_PO4_DELIVERABLE_MODEL_REPORT.md`.

### 2.1 Deliverable record surface (PO4 closed)

- Immutable fields
  (`[deliverableModel.js:117-124](src/product-operations/deliverableModel.js#L117-L124)`):
  `schemaVersion, id, workId, createdAt, content_identity, origin`.
- Content-locked fields
  (`[deliverableModel.js:128-134](src/product-operations/deliverableModel.js#L128-L134)`):
  `type, version, content_identity, instance_ref, build_ref` —
  additionally locked when `state` is `approved` or `archived`.

### 2.2 Content identity hashing (PO4 §14)

- `computeContentIdentity(content) = contentAddress(content)`
  (`[deliverableModel.js:254](src/product-operations/deliverableModel.js#L254)`).
- `contentAddress(content)` is `sha256` over the **full content bytes**;
  no frontmatter exclusion (the `payload_ref` is opaque to PO4 — see test
  BI at report line 633-634; `BI` — "PO4 does not validate the
  `payload_ref` content; the ref is opaque (Foundation contract)").
- PO4 close report §14 (lines 404-406): "`content_identity` (content
  identity is fixed; changing the payload forces a new Deliverable)".
- PO4 close report §13 (lines 371-372): "any content change forces a new
  Deliverable record, not an update — PO4 §13".

### 2.3 Lifecycle (PO4 closed)

- States
  (`deliverableModel.js:107-110`, close report §11): `draft`, `proposed`,
  `approved`, `archived`.
- Transitions
  (`deliverableModel.js:916-960`, close report §11): closed matrix;
  same-state retry is idempotent; `archived` is terminal.
- `supersedes` is **not** a state. Close report line 628-629: "PO4 does
  not introduce a `supersede` lifecycle transition; `supersedes` is a
  pointer, not a state." Close report line 184: "`supersedes` is a
  PO4-added pointer to a prior Deliverable this one replaces."

### 2.4 Revision semantics (PO4 §13)

- Revision is an **optimistic integer counter**, starts at 1, bumped on
  every `updateDeliverable` (line 904) and on every
  `transitionDeliverable` (line 954). Not a content version.
- Close report §13 (line 379): "PO4 uses the optimistic-revision
  pattern: each successful update increments the counter, but the
  counter is not a content version. The Deliverable's content version
  is its `version` field; revision is the optimistic-concurrency
  bookkeeping value."

### 2.5 Mutation operations (PO4 public surface)

- `createDeliverable(instanceRoot, input, opts)` — create a new record.
- `getDeliverable(instanceRoot, deliverableId)` — read current only
  (line 704-712). **No historical revision lookup.**
- `listDeliverables(instanceRoot, { filters })` — read all current.
- `updateDeliverable(instanceRoot, deliverableId, patch, opts)` — IN-PLACE
  mutation at the same file path. `const next = { ...current };`
  (line 804) — spread preserves `content_identity`, `createdAt`, and
  all other immutable fields. `next.updatedAt = nowStamp(now);`
  (line 903). `next.revision = current.revision + 1;` (line 904).
- `transitionDeliverable(instanceRoot, deliverableId, targetState, opts)`
  — closed transition matrix; bumps `revision` (line 954) and
  `updatedAt`; preserves `content_identity`.
- No `createRevision`. No `createNewRevision`. No `updateContent`.
  No `supersede`. No historical revision store.

### 2.6 Test surface that pins the behavior

- `tests/product-operations/deliverableModel.test.js`
  - **Test X** (lines 895-940): content change rejected at `approved`
    state.
  - **Test Y** (lines 943-970): annotation (metadata) change accepted at
    `approved`.
  - **Test BC** (lines 1771-1790): `content_identity` stays the same
    across multiple updates (the EXPLICIT test forbidding F1's needed
    behavior).
  - **Test BD** (lines 1796-1815): `createdAt` stays the same across
    multiple updates.
  - **Test BF** (line 626-627 close report): "PO4 updateDeliverable
    rejects attempt to change `workId` to a different Work."
  - **Test BG** (lines 628-629 close report): "`supersedes` is a
    pointer, not a state."
  - **Test BH** (lines 630-632 close report): "`supersedes` is
    validated: it must be a non-empty string id matching an existing
    record (or a deliberate `null` when not superseding)."

---

## 3. PO5 closed dependency — reconstruction

Read authoritatively from `src/product-operations/reviewModel.js`,
`src/product-operations/qaModel.js`, `tests/product-operations/reviewQaModel.test.js`,
and `CREATIO_OS_PO5_REVIEW_QA_REPORT.md`.

### 3.1 Target triple

- Review record (close report §5, source line 146-150): the create input
  REQUIRES three targeting fields:
  - `deliverableId: kebab-case id`
  - `deliverableContentIdentity: 'sha256:<64hex>'`
  - `deliverableRevision: integer >= 1`
- QA record (close report §6, source `qaModel.js`): identical triple.
- `createReview` (`reviewModel.js:246-263`) and `createQaAssessment`
  (`qaModel.js:283-307`) both call `getDeliverable` and reject the
  create call with `TARGET_MISMATCH` if the live record's
  `content_identity` or `revision` does not match the caller's
  claimed triple. **Exact-match at create time, not at evaluation
  time.**

### 3.2 Freshness model

- `evaluateReviewFreshness(instanceRoot, reviewId)` returns
  `CURRENT | STALE | INVALID` (close report §10, source
  `reviewModel.js:399-417`).
- `CURRENT`: live `content_identity` and live `revision` BOTH equal
  the recorded target (line 411-417).
- `STALE`: live `content_identity` OR live `revision` differs from the
  recorded target (line 399-410). The function returns
  `currentContentIdentity`, `currentRevision`,
  `recordedContentIdentity`, `recordedRevision` so the caller can
  re-target.
- `INVALID`: Deliverable missing, corrupt, or schema-unsupported
  (line 393).
- `evaluateQaFreshness` reuses the Review freshness helper
  (`qaModel.js:399-404`). Same triple. Same semantics.

### 3.3 Immutability of evaluation history

- Close report §11 (line 227-228): "**No `updateReview`, no
  `updateQaAssessment`, no `deleteReview`, no
  `deleteQaAssessment`.** Immutability is the contract (§19, §50)."
- The freshness function never mutates the record (close report §10,
  line 214).
- The history is append-only: a new evaluation must use a new id
  (close report §9, line 200-202).

### 3.4 PO5 surfaces that PO4 must satisfy

- PO5 reads ONLY the closed PO4 read API (`getDeliverable`) — close
  report §4, line 103-105.
- PO5 does **not** depend on any "look up Deliverable by content
  identity" or "look up Deliverable by revision" function. PO5 only
  reads the **current** record.
- If a closed PO4 path created a second live Deliverable record (same
  `id`, different `content_identity`, different `revision`), the
  existing `getDeliverable` would return that latest live record, and
  the freshness check on the old Review/QA would correctly transition
  from `CURRENT` to `STALE`. **This is the only place PO5 surfaces
  the distinction between revisions.** PO5 has no requirement that
  the Deliverable system keep a historical record; it only requires
  that the current record's `revision` and `content_identity` are
  truthful.

---

## 4. Foundation V1 boundary — reconstruction

Read from `CREATIO_OS_FOUNDATION_V1.md`.

- Foundation §3 (lines 70-85): the W3 client instance surface defines
  `records/deliverables/`, `records/reviews/`, `records/qa/`, etc.,
  as part of the Client-owned surface.
- Foundation §17 (lines 317-329): the "no real client" discipline
  requires that any architectural change be reasoned about against
  synthetic test instances first, and that migrations preserve
  client-owned data.
- Foundation §18 (lines 330-329): the closing conditions for V1
  establish that Product Operations V1 is closed when PO1–PO6 are
  each independently closed.
- Foundation §19 (lines 330-341): the post-Foundation rule requires
  that subsequent architectural changes be made through a corrective
  diagnostic like this one, not by editing closed contracts.

---

## 5. Closed semantic derivation

### 5.1 What is "revision" in the closed model?

- `revision` is an integer counter, NOT a content version, NOT a
  content snapshot, NOT a historical artifact.
- `content_identity` IS the content version. It is `sha256` over the
  full content bytes.
- The `(id, content_identity, revision)` triple on a single record
  does NOT identify a distinct historical artifact in the closed
  model. It identifies one record with one content version and an
  optimistic-concurrency counter.
- "Revision 1" and "revision 2" of a Deliverable, in the closed PO4
  contract, are two **states of the same file path** distinguished
  only by the integer counter. The rev1 record and the rev2 record
  share the same file path (`records/deliverables/<id>.json`).
  Going from rev1 → rev2 via `updateDeliverable` overwrites the
  file. Going from rev1 → rev2 via any other supported operation
  does not exist.

### 5.2 What is "content change support" in the closed model?

- Content change is supported EXACTLY by replacing the record (and
  thus the content_identity). PO4 §13 close report line 371-372
  states this: "any content change forces a new Deliverable
  record, not an update — PO4 §13."
- The supported record-replacement path is `createDeliverable` with
  a new `id`. The close report §14 (line 404-406) makes this
  explicit: "`content_identity` (content identity is fixed; changing
  the payload forces a new Deliverable)."
- A second record with a different `id` is a new Deliverable, not a
  revision of the old one. There is no relationship enforced in
  PO4 between the two records beyond the user-settable `supersedes`
  pointer (close report line 184, 628-629).
- A `supersedes` pointer is the ONLY PO4 field that records a
  relationship between two Deliverables. The CRU1 pilot's rev1
  record has `supersedes: null` (live record inspection), and the
  record schema permits a non-null `supersedes` value (test BH,
  line 630-632 close report).

### 5.3 What is the closed `create + update` pair?

- `createDeliverable` → `updateDeliverable` (with immutable field
  protection). Updates may mutate annotation/auxiliary fields
  (`metadata`, `references`, `assets`, `instance_ref`, `build_ref`,
  `supersedes`) and bump `revision` + `updatedAt`. Updates may NOT
  mutate `content_identity` (close report §14 + test BC).
- `createDeliverable` → `updateDeliverable` (with content field
  protection at `approved` / `archived` state). Content fields
  `type, version, content_identity, instance_ref, build_ref` are
  locked once the record leaves `draft`/`proposed` (test X).
- There is NO closed path that produces a record at the SAME file
  path with a DIFFERENT `content_identity` and a HIGHER `revision`.
  That would require either:
  (a) `updateDeliverable` to write a new `content_identity` —
      forbidden by immutable-fields list (line 122) and test BC
      (line 1779-1789), OR
  (b) A new operation that creates a second live record at the
      same `id` — does not exist in deliverableModel.js.

### 5.4 What is the closed isolated test?

- Test X (`deliverableModel.test.js:895-940`): at `approved` state,
  attempting to change a content field raises an error.
- Test BC (line 1771-1790): across N `updateDeliverable` calls, the
  `content_identity` of the SAME `id` is asserted to remain
  unchanged.
- Test BD (line 1796-1815): same for `createdAt`.
- Together, these tests PROVE that the closed PO4 contract does
  NOT permit a single `id` to carry two distinct
  `content_identity` values, and that any operator who needs a
  second content_identity for the same logical work must create a
  new `id`.

### 5.5 What is the closed `content_identity` hashing scope?

- `contentAddress(content)` is sha256 over the full content bytes
  referenced by `payload_ref`. PO4 treats `payload_ref` as opaque
  (test BI, close report line 633-634).
- There is NO closed support for "frontmatter exclusion" or any
  other partial-hash scheme. The Foundation contract explicitly
  defines `payload_ref` as opaque.
- A frontmatter change therefore DOES change `content_identity` by
  the closed hashing rule. Any Deliverable whose `payload_ref` is
  updated with new frontmatter has a new `content_identity`. The
  closed model treats this as a new Deliverable.

---

## 6. The defect surfaced by CRU1-F1

### 6.1 The operator's intent (CRU1-F1 directive)

- Goal: create Deliverable **revision 2** at the SAME `id` with a
  CORRECTED `content_identity` derived from a payload that has
  corrected frontmatter (`audit.evidenceCorpusRef`,
  `deliverable.createdAt`, `deliverable.updatedAt`).
- Expected by the directive:
  - `records/deliverables/docol-public-brand-audit-9d6904e5.json`
    becomes revision 2.
  - The file's `content_identity` is a NEW sha256 (different from
    `sha256:1644eeeb...`), because the payload bytes changed.
  - The rev1 record's content_identity (`sha256:1644eeeb...`) is
    preserved as a historical artifact (rev1 immutability gate,
    directive §3).
  - PO5 Review/QA for rev1 stay `CURRENT` (rev1 was ACCEPT/FAIL
    against that exact content_identity).
  - No new Review/QA for rev2 (operator explicit constraint).

### 6.2 What the closed PO4 contract can do

| Operator intent                                  | Closed PO4 path                          | Satisfies intent? |
| ------------------------------------------------ | ---------------------------------------- | ----------------- |
| Mutate annotations only (no content change)      | `updateDeliverable` with `metadata: {...}` | No — frontmatter is part of content |
| Bump revision in place                           | `updateDeliverable` (any patch)           | Partial — bumps revision but keeps `content_identity` |
| Change `content_identity` of an existing record  | None — immutable field, test BC enforces  | No — no closed path |
| Create a second record at the SAME `id`          | None — `id` is immutable, `createDeliverable` rejects duplicates | No — no closed path |
| Create a second record at a DIFFERENT `id`       | `createDeliverable` with new id, `supersedes: '<old-id>'` | Partial — creates a new logical Deliverable, not a revision |
| Preserve rev1 as a distinct historical artifact  | `supersedes` pointer on the new record; rev1 record left untouched on disk | Yes for the on-disk file, but the "historical artifact" is just a frozen file in a frozen location with no schema-level guarantee |

### 6.3 What PO5 requires of the Deliverable system

- PO5 needs `getDeliverable` to return the current record. Done.
- PO5 needs the current record's `revision` to be truthful. Done —
  `updateDeliverable` and `transitionDeliverable` both bump it.
- PO5 needs the current record's `content_identity` to be truthful.
  Done — `content_identity` is computed from the current payload
  ref's content at create time and is immutable across updates.
- PO5 needs the freshness check to be derivable from the current
  record. Done.
- PO5 does NOT require a "list of historical revisions" path. PO5
  only needs to detect `STALE` (i.e., the recorded target no longer
  matches the current record).
- **PO5 does not require, support, or benefit from a closed PO4 path
  that produces "rev2 of the same id with new content_identity"**.

### 6.4 Where the closed contracts intersect — and where they do not

- PO4 §13 + §14 (lines 371-372, 404-406 of close report): content
  change → new Deliverable record (new `id`).
- PO5 (close report §3, §10): target triple on the current record;
  freshness derived from current-vs-recorded.
- These contracts intersect consistently on the model: ONE
  Deliverable = ONE `id` = ONE `content_identity` = ONE current
  `revision` counter.
- The contracts do NOT intersect on a model where ONE `id` carries
  multiple `content_identity` values. That model is not
  contemplated by either closed contract.

### 6.5 The defect, stated

- The closed PO4 contract does not provide a path that produces
  "Deliverable id = docol-public-brand-audit-9d6904e5, revision = 2,
  content_identity = sha256:<NEWHASH>" while also preserving
  "Deliverable id = docol-public-brand-audit-9d6904e5, revision = 1,
  content_identity = sha256:1644eeeb..." as a distinct live or
  historically-queryable artifact.
- The only way to produce the new content_identity is
  `createDeliverable` with a new `id`. The result is a NEW
  Deliverable, not a revision.
- The only way to "preserve" rev1 is to leave its file untouched
  on disk. The closed model has no schema-level mechanism (such as
  a `superseded_by` reverse pointer, or a historical revision
  store) that prevents a future operator from accidentally
  mutating rev1.
- The CRU1-F1 directive required BOTH: "revision 2 with new
  content_identity" AND "rev1 preserved as a distinct historical
  artifact". The closed PO4 contract does not support this
  combination.

---

## 7. Classification gate

The directive asks for one of:

- **A. IMPLEMENTATION_GAP_AGAINST_CLOSED_SEMANTICS** — PO4 source has a
  bug; the closed contract says one thing and the code does another.
- **B. ARCHITECTURE_GAP_REQUIRING_EXPLICIT_CHANGE** — PO4 source is
  consistent with the closed contract; the operator's intent lies
  outside that contract and requires an explicit architectural change
  to be supported.

### 7.1 Test for A

A claim of "implementation gap" requires evidence that:

1. The PO4 close report / tests / spec explicitly say "rev N of id X
   may have a new content_identity while rev N-1 of id X stays
   distinct" or equivalent.
2. The source code does not implement that promise.

**Evidence the closed contract says the OPPOSITE** (not A):

- PO4 close report line 404-406: "`content_identity` (content
  identity is fixed; changing the payload forces a new Deliverable)."
- PO4 close report line 371-372: "any content change forces a new
  Deliverable record, not an update — PO4 §13."
- Test BC (line 1771-1790): "content_identity stays the same across
  multiple updates." This is the test that FORBIDS the F1 behavior.
- Test BH (line 630-632 close report): "`supersedes` is a
  PO4-added pointer to a prior Deliverable this one replaces."
  The word "prior Deliverable" — not "prior revision of this
  Deliverable".
- `supersedes` schema requires the target to be a different
  record (or `null`). It is not a within-record revision
  pointer.
- No `createRevision`, no `createNewRevision`, no `updateContent`
  function exists in `deliverableModel.js` (full file read:
  `createDeliverable`, `getDeliverable`, `listDeliverables`,
  `updateDeliverable`, `transitionDeliverable`,
  `_removeDeliverableFileForTest` only).
- The optimistic-revision pattern (close report §13, line 379)
  explicitly states: "the counter is not a content version".

**Conclusion**: the closed contract and the implementation are
consistent. They both say the same thing. A claim of A would be
contradicted by every source-proven citation above.

### 7.2 Test for B

A claim of "architecture gap requiring explicit change" requires
evidence that:

1. The operator's intent is coherent (it is — see directive).
2. The closed contracts do not support the intent (they do not —
   see §6).
3. The intent is reasonable within the Foundation V1 scope (it
   is — see §11 below).
4. An explicit architectural change is required to support it.

**All four conditions are met.** See §6.5 for (1) and (2). See
§8 for the minimum corrective contract that would be required.
See §11 for the cross-domain generality check.

### 7.3 Classification

**B. ARCHITECTURE_GAP_REQUIRING_EXPLICIT_CHANGE.**

The PO4 source is correct against the closed contract. The
closed contract is correct against the Foundation V1 closing
conditions. The operator's intent ("revision 2 with new
content_identity, rev1 preserved") is consistent with
real-world Deliverable lifecycle needs but is not what PO4 V1
promised. A future PO4+ (or a corrective extension to PO4) is
required to support it; making the change requires an explicit
architectural decision, not a source bug fix.

---

## 8. Minimum corrective contract (diagnostic only — not implemented)

The following is the MINIMUM set of explicit architectural changes
that, if adopted by a future PO4 corrective directive, would support
the operator's intent. This report does NOT implement them.

### 8.1 New field

- `superseded_by: <deliverableId> | null` — reverse pointer set on the
  older record when a new record supersedes it. Closes the "rev1
  has no machine-readable relationship to rev2" gap.

### 8.2 New operation

- `supersedeDeliverable(instanceRoot, oldDeliverableId, newPayload, opts)` —
  creates a new record at a new `id` (or at the same `id` with a new
  `content_identity` and bumped `revision`, depending on which of two
  architectural choices below is made), sets `supersedes: oldId` on
  the new record, sets `superseded_by: newId` on the old record,
  bumps `revision` on both, and leaves the old record's
  `content_identity` UNCHANGED.

### 8.3 Architectural choice (must be explicit)

Two distinct closed-model resolutions exist; this report names both
but does not choose. A future corrective directive must pick.

- **Choice B1**: New `id` per content_identity, with bidirectional
  `supersedes` / `superseded_by` pointers. Closer to the existing
  PO4 §13 + §14 model. Old record left on disk untouched. New
  record is a fresh `id` (e.g. `docol-public-brand-audit-9d6904e5-v2`).
  `updateDeliverable` remains the same; `supersedeDeliverable`
  becomes the official "create a new content version" path.

- **Choice B2**: Same `id` per content_identity, with `revision` as
  a true content version (no longer an optimistic-concurrency
  counter). Requires revising PO4 §13, §14, the immutable fields
  list, the hashing rule, test BC, test BD, the Foundation V3
  spec rows for `records/deliverables/`, and the PO5 freshness
  rule. Old record becomes a distinct historical record at a
  new path (e.g. `records/deliverables/<id>/rev-<n>.json`). This
  is a much larger change.

### 8.4 Migration / compatibility (B1 vs B2)

- **B1 migration**: existing records (like the CRU1 rev1) gain
  `superseded_by: null` and remain a valid starting point. No
  data migration required. New records follow the new
  convention.
- **B2 migration**: every existing record must be rewritten to
  move from `<id>.json` to `<id>/rev-1.json` (or similar). The
  on-disk path changes; any consumer that hard-codes the old
  path must change. PO4 close report §23 (post-PO4 rule) lists
  7 preservation requirements; B2 would require explicit
  exceptions to at least one of them.

### 8.5 Foundation boundary

- The new field, the new operation, and either B1 or B2 are all
  PO4-level changes. They do NOT cross into Foundation Governance
  (W10) or into Client Context.
- B1 is the smaller change. B2 is the larger one.
- Either choice preserves the Foundation §3 (W3 spec) surface;
  B2 requires extending it with the new historical revision
  path.

---

## 9. Cross-domain generality

The defect is not CRU1-specific. The same operator workflow
("QA failed on rev1 → correct the payload → produce rev2 with
new content_identity, preserve rev1 as a distinct historical
artifact") is required for every Deliverable type PO4 supports:

| Pilot / domain            | Deliverable type      | QA fail mode              | Revise path needed?      |
| ------------------------- | --------------------- | ------------------------- | ------------------------ |
| Public brand audit (CRU1) | `audit-report`        | frontmatter missing fields | Yes (the F1 trigger)     |
| Presentation build        | `presentation-deck`   | spec missing required slide | Yes                      |
| Website build             | `website-build`       | route map missing entry   | Yes                      |
| Proposal / pitch          | `proposal`            | section missing evidence  | Yes                      |
| Brand asset pack          | `brand-asset-pack`    | asset list incomplete     | Yes                      |
| Vertical design recipe    | `design-recipe`       | token list missing item   | Yes                      |

Every domain that uses PO4 with a `draft → proposed → approved →
archived` lifecycle, that runs QA against a `content_identity`,
and that needs to fix QA findings before approval, will hit this
same defect. The classification **B. ARCHITECTURE_GAP** is
therefore not CRU1-specific — it is a general property of the
PO4 V1 contract.

---

## 10. Review → REVISE + QA → FAIL → content-correction path

The CRU1-F1 directive §3 named a workflow that the closed
contracts do not natively support but that every real-world
Deliverable process needs:

- Review outcome: `REVISE`
  (PO5 close report §5, line 19: `ACCEPT | REVISE | REJECT`).
- QA outcome: `FAIL`
  (PO5 close report §6, line 22: `PASS | PASS_WITH_WARNINGS | FAIL`).
- Action: correct the payload's content, produce a new
  `content_identity`, preserve the rev1 record.

What PO4 currently supports:

- Review → REVISE: stored as a record outcome. No Deliverable
  state change is required by PO5.
- QA → FAIL: stored as a record aggregate. No Deliverable state
  change is required by PO5.
- Correcting the payload: the operator must produce a new
  `createDeliverable` call with a new `id` and a
  `supersedes: '<old-id>'` pointer.
- Preserving the rev1 record: the rev1 file is left untouched.
  PO5 freshness for the rev1 Review/QA correctly transitions to
  `STALE` once the current `getDeliverable(<old-id>)` returns
  nothing (or returns the new record if B1's pointer convention
  is adopted).
- Operator-controlled decision: yes, the operator can manually
  create the new record and set the pointer. PO4 does not
  prevent this. PO4 also does not help with it.

What PO4 does not natively support:

- A typed operation that bundles "create new + set
  `supersedes` + leave old untouched + bump old `revision`
  (audit-trail bump) + write a chain event for downstream
  consumers".
- A guaranteed-on-read freshness chain from rev1 to rev2 to
  rev3.

---

## 11. Foundation V1 boundary assessment

- The proposed change (§8) lives entirely inside the
  `records/deliverables/` zone, which is Client-owned (Foundation
  §3, line 70-85) and currently PO4-owned.
- It does not cross into Substrate (`src/`, `platform-core/`,
  `resources/`), into Studio (`studio/`), into Vertical
  (`verticals/<id>/`), or into Foundation Governance (W10).
- It does not change the W3 spec row for `records/deliverables/`
  at the Foundation level — it changes the contents of records
  inside that zone. (B2 would change the W3 spec row, B1 would
  not.)
- The Foundation §18 (closing conditions for V1) require that
  Product Operations V1 is closed when PO1–PO6 are each
  independently closed. PO4 V1 is closed. Extending PO4 is a
  post-V1 corrective, not a re-opening of PO4 V1.
- The Foundation §19 (post-Foundation rule) requires that
  subsequent architectural changes go through a corrective
  diagnostic like this one. This report is that diagnostic.

---

## 12. STOP

PO4 V1 is correctly closed. The closed contract is consistent
with the implementation. The CRU1-F1 defect is a
**B. ARCHITECTURE_GAP_REQUIRING_EXPLICIT_CHANGE**, not an
implementation gap. A future PO4 corrective directive is
required to support "revision N with new content_identity while
revision N-1 stays distinct". The minimum corrective contract
is documented in §8; the migration is documented in §8.4; the
architectural choice (B1 vs B2) is unresolved in this report and
must be made by an explicit future directive.

This report does NOT implement the change. It does NOT modify
the production source. It does NOT modify tests. It does NOT
modify the pilot. It does NOT push.

---

## 13. Source diff gate (verification)

- Two files added at Product Source root:
  - `CREATIO_OS_V1_C2A_PO4_REVISION_CONTRACT_RECONCILIATION.md`
  - `CREATIO_OS_V1_C2A_PO4_REVISION_CONTRACT_RECONCILIATION.json`
- No file modified, no file deleted, no source file touched.
- No pilot file touched.
- No test file touched.
- No push.

## 14. STOP (final)

DIAGNOSTIC ONLY. DO NOT IMPLEMENT. DO NOT MODIFY PRODUCTION
SOURCE. DO NOT MODIFY TESTS. DO NOT MODIFY PILOT. DO NOT PUSH.
