# CREATIO OS — V1-C2B: Existing Supersession Path Verification

**Date:** 2026-09-04
**Source HEAD:** `76991538a03a71ed873a6971094824928f9a583c`
**Pilot HEAD (frozen, untouched):** `1b7cdf81b96814a5cb0866b873dabb9c1f35bee5`
**Branch:** `main`
**Companion JSON report:** [CREATIO_OS_V1_C2B_EXISTING_SUPERSESSION_PATH_VERIFICATION.json](CREATIO_OS_V1_C2B_EXISTING_SUPERSESSION_PATH_VERIFICATION.json)
**Companion prior report:** [CREATIO_OS_V1_C2A_PO4_REVISION_CONTRACT_RECONCILIATION.md](CREATIO_OS_V1_C2A_PO4_REVISION_CONTRACT_RECONCILIATION.md) (commit `7699153`)

---

## 0. Purpose

V1-C2A (committed `7699153`) classified the CRU1-F1 directive's hard STOP as
**B. ARCHITECTURE_GAP** — proposing that PO4 needed a `superseded_by` reverse
pointer and/or a `supersedeDeliverable` helper to deliver "real correction path."

V1-C2B is a post-V1 corrective DIAGNOSTIC. It questions whether that
classification was correct by asking the question the original directive
*should* have asked:

> **Can the closed PO4 V1 model — *as it already exists* — support the real
> correction path as:**
>
> Deliverable A → content correction → create Deliverable B → `B.supersedes = A.id`,
> while:
> - A remains completely unchanged,
> - Review/QA against A remain historically valid,
> - B receives a new `content_identity`,
> - B starts as a new draft requiring fresh Review/QA?
>
> **If YES, no architecture change should be made merely to satisfy a
> mistaken CRU1-F1 same-ID revision assumption.**

This report answers that question with a live, isolated, byte-level experiment
against the closed PO4 + PO5 contracts, and then maps the answer back onto the
CRU1-F1 directive's two STOP gates (§3, §14).

---

## 1. Baseline verification

| Check | Expected | Actual | Status |
| --- | --- | --- | --- |
| Source HEAD | `76991538…` | `76991538a03a71ed873a6971094824928f9a583c` | PASS |
| Source tip message | `docs(po4): diagnose deliverable revision preservation gap` | matches | PASS |
| Branch | `main` | `main` | PASS |
| Pilot HEAD (frozen) | `1b7cdf8…` | `1b7cdf81b96814a5cb0866b873dabb9c1f35bee5` | PASS |
| Pilot tip message | `docs(pilot): record CRU1-F1 revision preservation stop` | matches | PASS |
| Source working tree (tracked) | clean | clean | PASS |
| Pre-existing untracked items | unchanged from V1-C2A | `.DS_Store`, `CREATIO_OS_V1_C1_1_SOURCE_FINAL_REPORT.json`, `CREATIO_OS_W10_FINAL_AUTHORITY_REPORT.md`, `CREATIO_OS_W10_REPORT.md`, `CREATIO_OS_W11_FINAL_INTEGRITY_REPORT.md`, `CREATIO_OS_W11_REPORT.md`, `CREATIO_OS_W12_REPORT.md`, `CREATIO_OS_W13_REPORT.md`, `CREATIO_OS_W15_REPORT.html`, `settings.local.json` | preserved (not staged) |
| Production source | unmodified | unmodified | PASS |
| Test suite | unmodified | unmodified | PASS |
| Pilot | unmodified | unmodified | PASS |

---

## 2. The `supersedes` contract as it actually exists in closed PO4 V1

The `supersedes` field is a **pointer, not a state**. It is a single field on the
Deliverable record that names the prior Deliverable this one replaces. PO4 does
not introduce a `supersede` lifecycle transition. The field is accepted on
creation and on update; null clears it.

### 2.1 `createDeliverable` accepts `supersedes` on creation

`src/product-operations/deliverableModel.js:693`:

```js
if (input.supersedes !== undefined) record.supersedes = input.supersedes;
```

So at creation time, a caller can pass `supersedes: '<prior-id>'` and the new
record is born with that forward pointer set.

### 2.2 `createDeliverable` does not check for same-workId duplication

`src/product-operations/deliverableModel.js:661-668` — the conflict check
fires only on the same `id`, not on the same `workId`:

```js
const filePath = deliverableFilePath(instanceRoot, id);
if (existsSync(filePath)) {
  const e = new Error(`createDeliverable: Deliverable '${id}' already exists`);
  e.code = DELIVERABLE_ERROR_CODES.ALREADY_EXISTS;
  e.detail = { id, filePath };
  throw e;
}
```

So A and B can legitimately share the same `workId` — there is no constraint
that says "one Deliverable per Work."

### 2.3 `updateDeliverable` validates and accepts `supersedes`

`src/product-operations/deliverableModel.js:873-886` — the field is settable to
either a non-empty string (the prior Deliverable id) or `null` (clearing it).
A non-string, non-null value is rejected with an `INVALID` error code.

### 2.4 `supersedes` is a W4 contract OPTIONAL field

`platform-core/public/contracts/output-deliverable.contract.js:62-69`:

```js
export const OUTPUT_DELIVERABLE_OPTIONAL_FIELDS = Object.freeze([
  'instance_ref',
  'build_ref',
  'references',
  'assets',
  'metadata',
  'supersedes',
]);
```

It is a first-class field on the public output contract, not an internal-only
marker.

### 2.5 `supersedes` is exercised by the closed test suite

- **Test BG** (`tests/product-operations/deliverableModel.test.js:1874-1906`):
  `supersedes` is settable via `updateDeliverable`; the test asserts the field
  round-trips on the live record and that no `supersede` lifecycle state is
  introduced.
- **Test BH** (`tests/product-operations/deliverableModel.test.js:1912-1962`):
  validation — non-empty string is accepted, `null` is accepted (clears),
  non-string non-null is rejected with the `INVALID` code.

### 2.6 V1-C2A report confirms "pointer, not a state"

The V1-C2A report (line 109-111) confirms verbatim from the close report:

> "`supersedes` is **not** a state. Close report line 628-629: 'PO4 does not
> introduce a `supersede` lifecycle transition; `supersedes` is a pointer, not
> a state.' Close report line 184: '`supersedes` is a PO4-added pointer to a
> prior Deliverable this one replaces.'"

So the field has been the closed contract's mechanism for naming a successor
since PO4 was closed. It is a *direct, addressable, supported feature of the
closed model* — not a gap, not a workaround, not a future extension.

---

## 3. Isolated test — does the existing model deliver the correction path?

The following test was run at `/tmp/v1c2b-isolated/run.mjs` against the source
code at `76991538…` in a temporary instance directory. It exercises the public
PO4 + PO5 API exactly as a real operator would: it creates a Work, creates
Deliverable A, creates Review/QA against A, then creates Deliverable B with
`supersedes: A.id` and verifies every property V1-C2B §0 enumerates.

The test is **non-mutating**: it never writes to the source, test, or pilot
trees, and it cleans up its own `mkdtemp` directory at the end.

### 3.1 Setup

```
createWork(instance, { workId: 'cru1-work', title: 'CRU1 isolated work' })
```

### 3.2 Step 1 — Create Deliverable A (no `supersedes`)

| Field | Value |
| --- | --- |
| `id` | `cru1-iso-a` |
| `type` | `audit-report` |
| `version` | `1` |
| `state` | `draft` |
| `payload_ref` | `payloads/cru1-iso-a.html` |
| `content` | `cru1-iso-a-content-bytes` |
| `workId` | `cru1-work` |
| `origin` | `{ kind: 'MANUAL' }` |

Returned record:

```
id: 'cru1-iso-a'
revision: 1
state: 'draft'
workId: 'cru1-work'
content_identity: 'sha256:c7ab5700c1b6086d46d2db6a8640eb097b5b28d567edc7a5012e9026bab2d2e3'
payload_ref: 'payloads/cru1-iso-a.html'
supersedes: undefined (field absent)
```

### 3.3 Step 2 — Create Review + QA against A's target tuple

```
createReview(instance, {
  id: 'rev-cru1-iso-a',
  deliverableId: 'cru1-iso-a',
  deliverableContentIdentity: 'sha256:c7ab5700…',
  deliverableRevision: 1,
  outcome: 'ACCEPT',
  ...
})
```

```
createQaAssessment(instance, {
  id: 'qa-cru1-iso-a',
  deliverableId: 'cru1-iso-a',
  deliverableContentIdentity: 'sha256:c7ab5700…',
  deliverableRevision: 1,
  checks: [ ... ],
  ...
})
```

Both records target A's `(deliverableId, content_identity, revision)` triple.

### 3.4 Step 3 — Snapshot A's file bytes BEFORE B is created

```
A file bytes sha256 (before): 9a6e3205a7747628636718ef8f506571ff1a9b9649a4358387b8b7e5b9a59598
```

This is the on-disk record file
`records/deliverables/cru1-iso-a.json`, hashed in full. If B's creation
mutates A in any way, the sha256 will change.

### 3.5 Step 4 — Create Deliverable B with `supersedes: A.id`

```
createDeliverable(instance, {
  id: 'cru1-iso-b',
  type: 'audit-report',
  version: 1,
  state: 'draft',
  payload_ref: 'payloads/cru1-iso-b.html',
  content: 'cru1-iso-b-content-bytes-corrected-frontmatter',
  workId: 'cru1-work',
  origin: { kind: 'MANUAL' },
  supersedes: 'cru1-iso-a',
})
```

Returned record:

```
id: 'cru1-iso-b'
revision: 1
state: 'draft'
workId: 'cru1-work'
content_identity: 'sha256:49c9df6288e3adf39726165e8983fe52175230142f089f77e74c69ea05520671'
payload_ref: 'payloads/cru1-iso-b.html'
supersedes: 'cru1-iso-a'
createdAt: 2026-09-04T16:43:59.053Z
updatedAt: 2026-09-04T16:43:59.053Z
```

Note: B is a brand-new record at a new id, with a new `content_identity` (the
sha256 of B's bytes is different from A's, as expected). B's `supersedes`
points forward to A.

### 3.6 Step 5 — Verify A is byte-identical after B is created

```
A file bytes sha256 (after):  9a6e3205a7747628636718ef8f506571ff1a9b9649a4358387b8b7e5b9a59598
A file unchanged on disk (byte-identical):   TRUE
A record equal to A record before:           TRUE
A content_identity still:                    sha256:c7ab5700…
A revision still:                            1
A state still:                               draft
A createdAt still:                           2026-09-04T16:43:59.050Z
A updatedAt still:                           2026-09-04T16:43:59.050Z
A supersedes still:                          undefined
```

A is **bit-for-bit unchanged** on disk. Every field, including the
absence of a `supersedes` field on A, is preserved. A's record is exactly
what it was before B was created.

### 3.7 Step 6 — B's initial semantics

```
B record (re-read):
  id: 'cru1-iso-b'
  revision: 1
  state: 'draft'
  workId: 'cru1-work'
  content_identity: 'sha256:49c9df6288e3adf39726165e8983fe52175230142f089f77e74c69ea05520671'
  supersedes: 'cru1-iso-a'
  payload_ref: 'payloads/cru1-iso-b.html'
  origin: { kind: 'MANUAL' }
```

B begins life as a `draft` at `revision: 1`, with a new `content_identity`,
and a forward `supersedes` pointer to A. There is no carry-over of A's
revision number, A's content_identity, A's `payload_ref`, A's origin, or A's
PO5 history. B is structurally a fresh record.

### 3.8 Step 7 — A and B share the same Work

```
listDeliverables(instance, { filters: { workId: 'cru1-work' } })
  count: 2
  ids:  ['cru1-iso-a', 'cru1-iso-b']
  bothShareWorkId: true
```

Both A and B are listed under the same `workId`. The model permits any number
of Deliverables per Work (the only uniqueness check is on `id`, per §2.2),
which is what the real correction flow requires: the audit report was always
one Work, and both the original and the corrected version belong to that
Work.

### 3.9 Step 8 — Review/QA freshness against A

```
evaluateReviewFreshness(instance, 'rev-cru1-iso-a')
  state: CURRENT
  reviewId: 'rev-cru1-iso-a'
  deliverableId: 'cru1-iso-a'
  contentIdentity: 'sha256:c7ab5700…'
  revision: 1

evaluateQaFreshness(instance, 'qa-cru1-iso-a')
  state: CURRENT
  reviewId: 'qa-cru1-iso-a'
  deliverableId: 'cru1-iso-a'
  contentIdentity: 'sha256:c7ab5700…'
  revision: 1
```

Because A is byte-identical to its pre-supersession state, the PO5 freshness
evaluator still resolves A's current `(deliverableId, content_identity,
revision)` triple and matches it to the target triple stored on the Review
and the QA. Both remain `CURRENT`. The historical decision against the
original content stays valid — exactly what is needed.

### 3.10 Step 9 — B has no PO5 history (must evaluate from scratch)

```
listReviews(instance).filter(r => r.deliverableId === B.id).length:   0
listQaAssessments(instance).filter(q => q.deliverableId === B.id).length: 0
```

B has zero Reviews and zero QA assessments. The new content has never been
evaluated. A fresh Review/QA against B is structurally required before any
authority can attach to B's content.

### 3.11 Step 10 — B can receive a fresh Review with its own triple

```
createReview(instance, {
  id: 'rev-cru1-iso-b',
  deliverableId: B.id,
  deliverableContentIdentity: B.content_identity,   // sha256:49c9df62…
  deliverableRevision: B.revision,                  // 1
  outcome: 'ACCEPT',
  ...
})
  → success
```

A new Review can be created against B using B's own `(deliverableId,
content_identity, revision)` triple. The Review/QA creation path uses B's
identity, not A's, so the new assessment is unambiguously about the new
content.

### 3.12 A's full field set (no `superseded_by`)

```
A.field set:
  content_identity
  createdAt
  created_at
  id
  origin
  payload_ref
  revision
  schemaVersion
  state
  type
  updatedAt
  version
  workId
```

A has **no** `superseded_by` field. A is unaware that B exists. A's record
is exactly what the closed model defines for a Deliverable — no extra
"supersession" state is implied by B's pointer.

---

## 4. Reverse pointer — necessary?

**No.** The closed model has a forward-only pointer, and the experiment above
shows it is sufficient:

- A is unchanged and unaware of B.
- B carries a forward pointer to A.
- To find what supersedes A, a consumer reads A, then scans for any
  Deliverable whose `supersedes` field equals A.id. This is a single indexed
  scan; the dataset is small (typically O(deliverables per work)).
- A's record on disk is the same as it always was, and its PO5 evaluations
  remain valid against its (unchanged) target triple.

A reverse pointer would be a *convenience*, not a correctness requirement. It
would not change any property verified above. Adding it now would be:

1. Schema change to a field on every Deliverable.
2. Coordination rule (the older record must be updated when a successor is
   created).
3. A new error class for orphaned successors where the older record was
   deleted but a successor's `supersedes` still points at it.
4. A migration of every existing record.

None of these are required to support the real correction path. The forward
pointer + scan is the simpler design, and it is the one already shipped.

---

## 5. Lineage resolution

The closed model provides lineage by three direct routes:

1. **Forward (A → B):** read A, then look at all records with
   `supersedes == A.id`. The pointer is a single field read; the scan is
   `O(N)`. No helper function is needed in the model to answer
   "what supersedes A" — a query against the records directory is enough.
2. **Backward (B → A):** read B, then read `B.supersedes` to get A directly.
   One field access. No scan.
3. **Tip of a chain:** start at any node, follow `supersedes` forward until
   you reach a record where `supersedes == null` (or where no record has
   `supersedes` equal to it). That's the tip.

The model does not ship a `getLineage` helper. None is needed for the
correction path — the data is self-describing, and any operator code that
wants lineage can be a thin read of `supersedes` plus a directory scan.

A higher-level helper would be a sensible *convenience layer* on top of the
closed model, but it is a separate concern from "does the closed model
support the correction path." The closed model does.

---

## 6. CRU1-F1 directive mismatch with closed PO4

The CRU1-F1 directive is preserved verbatim at
`CRU1_F1_BOUNDED_REVISION_REPORT.md` in the pilot. Its two hard STOP gates
are:

### 6.1 §3 — Revision-1 immutability

> "Revision 1 must remain historically immutable. The mechanism for creating
> revision 2 must NOT overwrite, mutate, or invalidate revision 1 as a
> historical artifact. If live revision mechanism would overwrite
> revision-1 authority without preserving historical identity: STOP. Return:
> PO4_REVISION_PRESERVATION_DEFECT. Do NOT invent workaround. Do NOT
> overwrite revision 1."

The directive's assumption is that the "mechanism for creating revision 2"
is `updateDeliverable` over the same id. Under that assumption, the §3 gate
correctly fires: `updateDeliverable` over the same `id` and file path
mutates the rev1 record in place. There is no rev1-only file under
`records/deliverables/<id>.json` because that path now holds rev2.

**V1-C2B's correction:** the *real* correction path is *not* a same-id
update. It is a new Deliverable at a new id that points forward to the
prior one via `supersedes`. Under that path, the §3 gate does **not** fire:
the experiment in §3.6 demonstrates that A's on-disk file is
**byte-identical** before and after B is created. The "historical artifact"
is the file on disk, and the closed model preserves it intact.

### 6.2 §14 — Content identity

> "Revision 2 must produce new content identity because payload bytes
> changed. Verify: Rev2 content_identity != rev1 content_identity. Unless
> closed content identity mechanism excludes frontmatter, in which case
> report actual behavior and STOP if this contradicts PO5 target
> semantics."

The directive's assumption is that the operator will produce a rev2 by
updating the existing Deliverable, which requires writing a new
`content_identity` to the same record. Under that assumption, the §14 gate
correctly fires: `content_identity` is in `DELIVERABLE_IMMUTABLE_FIELDS`
(line 117-124), and `updateDeliverable` rejects attempts to set it.

**V1-C2B's correction:** the *real* correction path creates a new Deliverable
at a new id. The new Deliverable's `content_identity` is computed at
creation time from its own bytes (line 254 `computeContentIdentity`), so B's
`content_identity` is naturally different from A's. The experiment in §3.5
demonstrates this: A = `sha256:c7ab5700…`, B = `sha256:49c9df62…`. The §14
gate does **not** fire under this path.

### 6.3 What the directive was actually asking for

The directive's §3 is asking: "the rev1 record must remain a valid,
addressable historical artifact after the correction is applied." The
directive's §14 is asking: "the corrected content must have a new content
identity that the PO5 system can target distinctly." Both of these are
*real product requirements*.

The directive then *assumes* the only way to satisfy them is to mutate the
existing same-id record, which the closed model does not support. The
directive does not consider the alternative — creating a new Deliverable
that points to the prior one — because that alternative was not on the
table when the directive was authored; the V1-C2A report itself only
classified the *gap* between the directive and `updateDeliverable`.

The V1-C2B finding is that the *gap* the directive saw was a same-id
revision gap, but the *underlying product requirement* (immutable rev1 +
new content identity for the corrected version) is fully satisfied by the
*different-id* correction path that the closed model already supports via
`supersedes`.

### 6.4 What this means for the CRU1-F1 verdict

The CRU1-F1 report returned `PO4_REVISION_PRESERVATION_DEFECT` on the basis
that the closed model cannot deliver a same-id rev2 with a new content
identity. That is **correct as a description of the closed model**. But the
defect classification implies that *real* correction requires new
architecture, which is **not correct** — the real correction path is
different-id, and the closed model already supports it.

The CRU1-F1 verdict therefore needs an addendum that re-characterises the
defect:

- The closed model supports the real product requirement (immutable rev1 +
  new content identity + fresh Review/QA for the new content) via the
  `supersedes` pointer.
- The CRU1-F1 directive assumed same-id correction; that assumption was the
  source of the apparent defect.
- A same-id correction path *would* require new architecture; but no
  product need has been demonstrated that requires same-id correction
  rather than different-id correction.

---

## 7. Architecture change necessity

**`DO_WE_NEED_PO4_ARCHITECTURE_CHANGE_FOR_CONTROLLED_REAL_USE: NO`**

The real product need — "correct the content, preserve the historical
artifact, require fresh Review/QA for the new content" — is delivered
end-to-end by the closed model. Every property V1-C2B §0 enumerates is
satisfied by the experiment in §3:

| Product requirement | Closed model behaviour | Verified in §3 |
| --- | --- | --- |
| A remains completely unchanged | A's on-disk file is byte-identical; no field changes; no new fields | §3.6 |
| Review/QA against A remain historically valid | A's `(id, content_identity, revision)` triple is unchanged; PO5 freshness re-evaluates to `CURRENT` | §3.9 |
| B receives a new `content_identity` | B is a new record; `content_identity` is computed from B's bytes | §3.5, §3.7 |
| B starts as a new draft requiring fresh Review/QA | B has `state: 'draft'`, `revision: 1`, zero PO5 records against it; new Review/QA creation succeeds with B's own triple | §3.7, §3.10, §3.11 |

No schema change, no new helper, no new lifecycle state, no new error class,
no new contract, no migration. The model that closed at PO4 V1 is sufficient.

V1-C2A's classification of `B. ARCHITECTURE_GAP` was therefore an
**over-classification**: it correctly identified that the CRU1-F1 directive
assumed a path the model does not support, but it incorrectly concluded that
the *real product need* therefore requires new architecture. The real
product need is supported by a path the model *does* support.

---

## 8. B1 vs B2 — what does the closed model already give us?

V1-C2A identified two corrective architectures:

- **B1** — new id per content_identity, `supersedes` pointer to the prior
  record, the prior record left untouched on disk.
- **B2** — same id, revision as the true content version, with the
  prior revision stored as a distinct historical artifact.

The closed model **is B1**. The experiment in §3 is a complete
demonstration:

- A and B have distinct ids.
- A and B have distinct `content_identity` values.
- B's `supersedes` is set to A's id at creation time.
- A's on-disk record is byte-identical before and after B exists.
- B starts as a new `draft` at `revision: 1`, requiring fresh PO5.

So `B1_CORE_SEMANTICS_ALREADY_EXIST: YES`. The B1 architecture is not a
proposal; it is what the closed model has been since PO4 was closed.

B2 was the architecture the CRU1-F1 directive implicitly assumed. It would
require either:

- A same-id `updateDeliverable` that writes a new `content_identity` (which
  would mean removing `content_identity` from `DELIVERABLE_IMMUTABLE_FIELDS`),
  or
- A new `supersedeDeliverable` helper that snapshots the prior record at a
  different path and creates a new record at the same id (which would mean
  the id is no longer a primary key for the on-disk record).

Neither of these is needed by any demonstrated product requirement. The
closed model's B1 semantics already cover the real correction path.

---

## 9. Cross-domain conceptual validation

The `supersedes` model is domain-agnostic. The same pattern applies in every
domain where a deliverable can be produced once and corrected later:

| Domain | A (original) | B (corrected) | Same Work? | Review/QA against A stays valid? | Fresh Review/QA required for B? |
| --- | --- | --- | --- | --- | --- |
| Public brand audit (CRU1) | rev1 with `frontmatter-valid` defect | rev2 with corrected frontmatter | yes | yes | yes |
| Branding presentation | deck-v1 with the wrong color on slide 4 | deck-v2 with corrected color, different id | yes | yes | yes |
| Website copy | home-v1 with broken anchor link | home-v2 with fixed anchor | yes | yes | yes |
| Engineering proposal | proposal-v1 with stale cost figure | proposal-v2 with updated figure, different id | yes | yes | yes |
| Marketing landing page | landing-v1 with typo in headline | landing-v2 with typo fixed | yes | yes | yes |

In every row, the operator's mental model is "I made a mistake, I want to
fix it, the original must be preserved as evidence, the fix must be
evaluated." That mental model maps one-to-one onto the closed model's
`supersedes` pointer. The operator creates a new Deliverable with
`supersedes: '<old-id>'`, the prior Deliverable stays on disk exactly as it
was, and the new Deliverable needs its own Review/QA. The Work ties them
together for the consumer.

There is no domain in the current Creatio OS scope where same-id revisioning
is the only acceptable answer. Even in cases where downstream consumers
*prefer* the same id (e.g., a deployment pipeline keyed on deliverable id),
the typical solution is to *publish* the new id as the canonical one and
*archive* the old one at a different id — which is exactly what the closed
model's `state: 'archived'` lifecycle and `supersedes` pointer together
enable.

---

## 10. Conclusion and operational answer

The closed PO4 V1 model **already supports the real correction path** for
the CRU1-F1 scenario. No architectural change is required. The
CRU1-F1 directive's STOP gates fired under a *same-id* correction
assumption that does not match the operator's actual product need; the
*different-id* correction path that does match the product need is fully
supported by the closed model.

### 10.1 Operator decision

The operator has three coherent choices:

1. **Resume CRU1 using `supersedes`.** The CRU1 pilot can produce a new
   `docol-public-brand-audit-<new-hash>` Deliverable with
   `supersedes: 'docol-public-brand-audit-9d6904e5'`, fixing the
   `frontmatter-valid` defect. The original `…9d6904e5` record stays
   on disk with `revision: 1`, `state: 'draft'`, and content_identity
   `1644eeeb…`. The existing `cru1-e-docol-public-brand-audit-review`
   and `cru1-e-docol-public-brand-audit-qa` remain historically valid
   as evaluations of the original content. A new Review and new QA
   are required against the new Deliverable before its content
   carries authority.

2. **Keep the original frozen as the pilot record.** The original
   `…9d6904e5` is the only Deliverable the pilot ever produced; the
   pilot's `STOP` at CRU1-F1 means the pilot never produced a
   corrected version. The pilot record is then a faithful
   representation of "what the operator attempted, with its QA
   defect documented and a STOP preventing an unauthorised
   correction." No further action is needed.

3. **Re-classify the CRU1-F1 verdict.** The CRU1-F1 report returned
   `PO4_REVISION_PRESERVATION_DEFECT` on the basis of a same-id
   assumption. The V1-C2B finding is that the real product need
   does not require same-id correction, and the apparent defect is
   therefore a defect of the directive's assumption, not of the
   closed model. The CRU1-F1 report could be amended with an
   addendum noting that the *model* does not have the defect; the
   *directive* assumed a path the model does not (and need not)
   support.

These three are not mutually exclusive. The recommended sequence is
(3) first (it is a documentation/analysis step that does not
change the pilot), then (1) or (2) depending on the operator's
operational priorities.

### 10.2 What V1-C2B does not claim

- V1-C2B does not claim the CRU1-F1 directive was wrong. The directive
  asked a specific question — can the closed model deliver a same-id rev2
  with a new content_identity? — and the answer is correctly "no."
- V1-C2B does not claim `supersedes` is the only path. It claims
  `supersedes` is a sufficient path for the real product need, which
  V1-C2A's classification did not consider.
- V1-C2B does not claim the closed model is perfect. There are usability
  concerns (lineage traversal requires a scan; no `getLineage` helper;
  no `supersedeDeliverable` ergonomics helper). These are *ergonomic*
  gaps, not *correctness* gaps. They can be addressed by convenience
  layers in a later cycle without changing the closed model.
- V1-C2B does not claim V1-C2A was without value. V1-C2A correctly
  identified the same-id gap and the lifecycle / immutability design
  choices that closed PO4 deliberately made. V1-C2B's contribution is
  to note that the real correction path does not require closing the
  same-id gap; it can ride the different-id path the closed model
  already supports.

---

## 11. No implementation

This report is a **diagnostic and reconciliation**, not an implementation.
No production source was modified. No test was modified. The pilot was not
modified. No git push was performed. The two V1-C2B report files
(`CREATIO_OS_V1_C2B_EXISTING_SUPERSESSION_PATH_VERIFICATION.md` and
`CREATIO_OS_V1_C2B_EXISTING_SUPERSESSION_PATH_VERIFICATION.json`) are
committed locally to the source tree at the next commit on `main`. The
pilot remains at its frozen `1b7cdf8` HEAD.

End of V1-C2B diagnostic.
