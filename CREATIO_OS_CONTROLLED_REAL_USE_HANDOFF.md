# Creatio OS — Controlled Real Use Handoff
## V1 closed-status, operator flow, public API, constraints, pilot selection

**Status:** Handoff document for CRU0.
**Parent commit:** `9146ad5 feat(product-operations): real-use readiness gate (PO8)`.
**Contractual base:** `CREATIO_OS_PRODUCT_OPERATIONS_V1.md` (PO0–PO8, closed).
**Audience:** Operator preparing CRU1. **Not** an architecture document.
**Scope:** This document is the *single handoff* for someone about to run
the first controlled real engagement against the closed V1 surface. It
covers closed status, the operator flow, the public API surface as it
actually exists in the source today, the constraints that flow from the
PO8 readiness gate, the pilot selection criteria, and the safety
guardrails for Creatio-as-client.

---

## 1. Closed V1 status (verdict, not aspiration)

PO0 closed on top of Foundation V1. PO1–PO8 each closed on top of the
previous one, each on top of Foundation V1, with no Foundation
modification. PO8 — the **real-use readiness gate** — is the final V1
wave and closed at `9146ad5`. PO8 §1, §4 assert the four V1
gating questions, each answered **PASS**:

| Question | PO8 § | Verdict |
|----------|-------|---------|
| Chain coherence (PO1–PO6 end-to-end on a fresh instance) | §4.1, §C | **PASS** |
| Anti-centrality (no central-service token in PO source) | §4.2, §K | **PASS** |
| Storage authority (each layer writes only to its own root) | §4.3, §D/L/M | **PASS** |
| Failure honesty (closed error codes fire on bad inputs) | §4.4, §F/H | **PASS** |

PO8's headline lines from the report:

```
REAL_USE_READINESS: YES
CONTROLLED_REAL_USE_ALLOWED: YES
DEFECTS: 0
BLOCKING_DEBT: 0
```

PO8 did **not** start PO9. PO9 is a separate, future wave gated on a
real engagement, not on architecture readiness. The closed V1 surface
is a *gate*, not a launch.

---

## 2. What V1 is and is not

### 2.1 What V1 *is*

- A **closed, contract-locked** product operations surface: Work,
  Requirement, Readiness, Capability, Operational Binding, Deliverable,
  Review/QA, Operational Feedback, Derived Learning.
- A **recording** surface, not an executing one. Every step is a
  synchronous function call against the closed API; results are
  written to JSON under the instance root; nothing runs in the
  background.
- **Idempotent on the same content**. A work id derived from
  `{title}` is the same id for the same title. A deliverable id
  derived from `{type, title, content}` is the same id for the same
  payload. The only ephemeral ids are runtime session ids
  (`ephemeralId()` from `identityMachine.js`), which are UUID v4 and
  not used by the V1 recording surface.
- **Self-consistent across re-init**. An `already-initialized`
  instance is preserved byte-for-byte; only the `resume` path
  completes a half-done init.
- **Authority-clean**. PO1 writes only to `domain/works/`. PO4 to
  `records/deliverables/`. PO5 (review) to `records/reviews/`. PO5
  (QA) to `records/qa/`. PO6 (feedback) to `records/operational-feedback/`.
  PO6 (learning) writes nothing.

### 2.2 What V1 is *not*

- **Not a runtime.** There is no `runtime/materialized/` automatic
  execution, no scheduler, no daemon, no auto-orchestration. The
  `runtime/materialized/` directory exists on disk but is empty.
- **Not a database.** All persistence is JSON files under the
  instance root. There is no SQLite, no Postgres, no embedded
  engine.
- **Not a UI.** The closed V1 surface is library functions. The
  installer CLI (`bin/creatio-os.js`) is the only operator-facing
  surface, and only for `init`.
- **Not a Connector layer.** No external API integration. No Slack,
  no Drive, no Figma, no Notion, no Adobe. The Vertical manifest
  schema *names* `product_operations_requirements` as an extension
  key but no Vertical currently fills it.
- **Not a real Vertical.** The only Vertical in the tree,
  `verticals/monthly-content-planning/`, is `experimental` and
  `0.1.0`. It is **not** part of the V1 closed surface in the sense
  the V1 contract is.
- **Not a multi-actor system.** Single-author append-only. No
  collaboration, no network, no real-time updates.

---

## 3. The operator flow (the actual chain)

For each Work, the operator walks the chain in this order. Each step
is a call into `src/product-operations/<model>.js`. The runbook has
the function signatures; this section is the *narrative* of what
happens at each step, classified by data flow type.

### Step 1 — Create a Work

- **Type:** WRITE.
- **Operator decision:** Title (becomes the work id). Intent
  (free-form prose). `clientScope` (free-form reference; not used
  for routing).
- **Side effect:** `<root>/domain/works/<workId>.json` is written.
- **Returns:** `{ id, status: 'planned', revision: 1, … }`.
- **Operator-visible failure:** bad title (slug derivation) →
  `WORK_ID_INVALID`. Disk error → propagates.

### Step 2 — Define Requirements

- **Type:** DERIVED (validation) + EXPLICIT HUMAN DECISION.
- **Operator decision:** For each requirement, the kind
  (`CONTEXT | EVIDENCE | INPUT | INSTALLED_PACKAGE`), the
  requiredness (`REQUIRED | RECOMMENDED`), the source
  (`WORK | CAPABILITY | VERTICAL | CALLER`), and the target
  (a file path, a package name, etc.).
- **Side effect:** None on disk (requirements are *about* the Work
  but are stored inside the Work record's `requirements` array, or
  carried by the operator; the V1 contract is the validate
  function, not a separate file).
- **Returns:** Normalized requirement objects with `id`.

### Step 3 — Evaluate Readiness

- **Type:** DERIVED.
- **Operator decision:** None. The function reads the Work +
  requirements + inputs + (optional) vertical adapter and returns
  the closed three-state verdict.
- **Side effect:** None on disk.
- **Returns:** `{ status: READY | READY_WITH_GAPS | BLOCKED, gaps,
  satisfied }`.

### Step 4 — Resolve Capabilities

- **Type:** DERIVED.
- **Operator decision:** None. The function reads
  `studio/MANIFEST.yaml` and any Vertical manifests and produces the
  registry. The 4 Studio Capability IDs are read from
  `capability_families.skills.files`.
- **Side effect:** None on disk (registry is in-memory).
- **Returns:** `registry` (Map by name, Map by vertical, studioIds,
  verticalIds).

### Step 5 — Create an Operational Binding

- **Type:** WRITE (binding is stored in the Work record's revision
  history; the V1 contract is a function call, not a separate file).
- **Operator decision:** Mode. `DIRECT_CAPABILITIES` with
  explicit `capabilityIds` is the preferred first-pilot mode.
  `UNBOUND` for advisory-only Works. `VERTICAL` for the one
  experimental Vertical — explicitly **not** the first pilot.
- **Side effect:** Work's `binding` field updated, `revision`
  bumped.
- **Returns:** `{ freshness: CURRENT | STALE | INVALID, ...binding }`.
- **Operator-visible failure:** `HYBRID_NOT_SUPPORTED` if both
  `capabilityIds` and `verticalId` are non-empty.

### Step 6 — Create a Deliverable

- **Type:** WRITE.
- **Operator decision:** Type (free-form slug), title, summary,
  content (structured payload — the model does not interpret it).
- **Side effect:** `<root>/records/deliverables/<id>.json` is
  written.
- **Returns:** `{ id, revision: 1, status: 'draft', … }`.
- **Operator-visible failure:** `DELIVERABLE_ID_INVALID` (bad id
  shape) or `DELIVERABLE_TERMINAL_STATE` (revising an archived
  deliverable).

### Step 7 — Review + QA

- **Type:** WRITE.
- **Operator decision:** Review outcome (`ACCEPT | REVISE |
  REJECT`). QA checks (free-form `id` + `result` from
  `QA_CHECK_RESULTS`).
- **Side effect:** `<root>/records/reviews/<id>.json`,
  `<root>/records/qa/<id>.json`.
- **Returns:** The records.
- **Operator-visible failure:** `REVIEW_INVALID_TARGET` (reviewing
  a missing deliverable). `REVIEW_INVALID_OUTCOME` (bad outcome
  string).

### Step 8 — Record Operational Feedback

- **Type:** WRITE.
- **Operator decision:** Category, severity, observation.
- **Side effect:** `<root>/records/operational-feedback/<id>.json`.
- **Returns:** The record.
- **Operator-visible failure:** `FEEDBACK_INVALID_ID`,
  `FEEDBACK_ALREADY_EXISTS`.

### Step 9 — Invoke Learning (manual)

- **Type:** DERIVED.
- **Operator decision:** When to invoke. The closed V1 surface does
  not auto-invoke.
- **Side effect:** None on disk.
- **Returns:** Work + Client aggregate signal counts.

### Step 10 — (No Step 10)

There is no Step 10. The V1 chain ends at Learning.

---

## 4. Public API surface (as exported by `src/product-operations/`)

The operator should import only the functions and constants in this
section. Anything prefixed with `_` or returned from `_INTERNAL` is
**internal** and must not be imported by operator code.

### 4.1 PO1 — Work (`workModel.js`)

```
createWork(instanceRoot, input, { now })
getWork(instanceRoot, workId)
listWorks(instanceRoot, { state })
updateWork(instanceRoot, workId, patch, { now, expectedRevision })
transitionWork(instanceRoot, workId, targetStatus, { now })
deriveStableWorkId({ title })
isValidWorkId(workId)
WORK_STATES
WORK_TRANSITIONS
WORK_STORAGE_DIR = 'domain/works'
WORK_FILENAME_EXTENSION = '.json'
WORK_SCHEMA_VERSION = 1
WORK_INITIAL_STATE = 'planned'
WORK_MUTABLE_FIELDS
WORK_IMMUTABLE_FIELDS
TERMINAL_WORK_STATES
WORK_ERROR_CODES
```

### 4.2 PO2 — Requirements + Readiness (`requirementModel.js`, `readiness.js`)

```
validateRequirement(req)            // returns normalized; throws REQUIREMENT_INVALID
validateRequirementSet(requirements)
deriveRequirementId({ workId, kind, target, requiredness, source, position })
REQUIREMENT_KINDS
REQUIREMENT_REQUIREDNESS
REQUIREMENT_SOURCES
REQUIREMENT_SCHEMA_VERSION = 1
REQUIREMENT_ERROR_CODES

evaluateWorkReadiness({ instanceRoot, workId, requirements, inputs, verticalAdapter })
READINESS_STATES
READINESS_SCHEMA_VERSION = 1
READINESS_ERROR_CODES
```

### 4.3 PO3 — Capability + Vertical + Binding (`capabilityModel.js`, `capabilityRegistry.js`, `verticalCandidate.js`, `operationalBinding.js`, `requirementComposition.js`)

```
validateCapability(cap)
validateCapabilitySet(capabilities)
validateCapabilityDeclaredRequirements(declarations)
deriveCapabilityId({ kind, name, source, position })

buildCapabilityRegistry({ instanceRoot, verticalManifests, options })
getCapabilitiesForVertical(registry, verticalId)
getCapabilityEntry(registry, capabilityName)
getVerticalsRealizingCapability(registry, capabilityName)
extractStudioCapabilityIdsFromManifest(manifestPath)
CAPABILITY_KINDS
CAPABILITY_AVAILABILITY
CAPABILITY_EXECUTABLE_AVAILABILITY = ['REALIZED']
CAPABILITY_FRESHNESS
CAPABILITY_SCHEMA_VERSION = 1
CAPABILITY_ERROR_CODES
CAPABILITY_REGISTRY_SCHEMA_VERSION
CAPABILITY_REGISTRY_ERROR_CODES
STUDIO_CAPABILITY_FAMILY = 'skills'
STUDIO_MANIFEST_PATH = 'studio/MANIFEST.yaml'
STUDIO_SKILL_DIR = 'studio/skills'
ORIGIN_KINDS = ['MANUAL', 'RUNTIME_BUILD']

buildVerticalCandidate({ ... })
buildVerticalCandidateList({ ... })
isExecutableCapabilityAvailability(availability)
VERTICAL_CANDIDATE_SCHEMA_VERSION
VERTICAL_CANDIDATE_ERROR_CODES
VERTICAL_REQUIREMENTS_EXTENSION_KEY = 'product_operations_requirements'

createOperationalBinding({ workId, mode, capabilityIds, verticalId, sourceScope,
                           createdAt, registry, candidateList, options })
evaluateBindingFreshness({ binding, registry, candidateList })
deriveBindingId({ workId, mode, capabilityIds, verticalId, sourceScope, createdAt })
OPERATIONAL_BINDING_MODES
OPERATIONAL_BINDING_FRESHNESS
OPERATIONAL_BINDING_SCHEMA_VERSION
OPERATIONAL_BINDING_ERROR_CODES

composeBindingToRequirements({ binding, requiredness, options })
composeBindingsToRequirements({ bindings, requiredness, options })
stripProvenance(contributions)
REQUIREMENT_COMPOSITION_SCHEMA_VERSION
REQUIREMENT_COMPOSITION_ERROR_CODES
```

### 4.4 PO4 — Deliverable (`deliverableModel.js`)

```
createDeliverable(instanceRoot, input, { now })
getDeliverable(instanceRoot, deliverableId)
listDeliverables(instanceRoot, { filters })
updateDeliverable(instanceRoot, deliverableId, patch, { now, expectedRevision })
transitionDeliverable(instanceRoot, deliverableId, targetStatus, { now })
deriveStableDeliverableId({ type, title, content })
isValidDeliverableId(id)
DELIVERABLE_LIFECYCLE_STATES
DELIVERABLE_TRANSITIONS
DELIVERABLE_STORAGE_DIR = 'records/deliverables'
DELIVERABLE_FILENAME_EXTENSION = '.json'
DELIVERABLE_SCHEMA_VERSION = 1
DELIVERABLE_INITIAL_STATE = 'draft'
DELIVERABLE_MUTABLE_FIELDS   // (see source)
DELIVERABLE_IMMUTABLE_FIELDS
TERMINAL_DELIVERABLE_STATES = ['archived']
DELIVERABLE_ERROR_CODES
DELIVERABLE_ID_REGEX
```

### 4.5 PO5 — Review + QA (`reviewModel.js`, `qaModel.js`)

```
createReview(instanceRoot, input, { now })
getReview(instanceRoot, reviewId)
listReviews(instanceRoot, { filters })
evaluateReviewFreshness(instanceRoot, reviewId)
evaluateFreshnessForReview(instanceRoot, review)
REVIEW_OUTCOMES
REVIEW_ERROR_CODES

createQaAssessment(instanceRoot, input, { now })
getQaAssessment(instanceRoot, qaId)
listQaAssessments(instanceRoot, { filters })
evaluateQaFreshness(instanceRoot, qaId)
aggregateQaChecks(checks)
QA_AGGREGATES
QA_CHECK_RESULTS
QA_ERROR_CODES
EVAL_ID_REGEX
EVAL_ERROR_CODES
```

### 4.6 PO6 — Feedback + Learning (`feedbackModel.js`, `learningModel.js`)

```
createOperationalFeedback(instanceRoot, input, { now })
getOperationalFeedback(instanceRoot, feedbackId)
listOperationalFeedbacks(instanceRoot)
isValidFeedbackId(id)
FEEDBACK_ID_REGEX
FEEDBACK_ERROR_CODES
ORIGIN_KINDS

deriveWorkLearning(instanceRoot, workId, opts)   // 3 args
deriveClientLearning(instanceRoot, opts)         // 2 args — see runbook §2.9
LEARNING_SIGNAL_KINDS                           // 11 closed kinds
```

### 4.7 Internal — DO NOT IMPORT

The following are internal helpers and are not operator API:

- `atomicWriteJson`, `nowStamp`, `safeJoinInstancePath`
- `evalDirPath`, `evalFilePath`, `listEvalIds`, `readEvalFile`,
  `ensureEvalDir`
- `feedbackDirPath`, `feedbackFilePath`, `listFeedbackIds`,
  `readFeedbackFile`, `ensureFeedbackDir`
- `computeContentIdentity`
- `_INTERNAL` (the frozen object)
- Anything prefixed with `_` (`_removeDeliverableFileForTest`,
  `_removeWorkFileForTest`, `_reviewQaShared`,
  `_learningFeedbackShared`, etc.)

If a function is not in §4.1–§4.6, it is internal.

---

## 5. Operational friction (what the operator will feel)

This is a candid, non-aspirational list of friction the operator
will encounter on the first engagement. None of these are defects —
they are properties of the closed V1 surface that the operator must
work with.

1. **No `runtime/` execution.** Every step is a manual function call.
   The operator scripts the chain (Node script, shell loop, or
   manual). V1 has no command like `creatio-os advance <workId>`.
2. **Work id is the title slug.** If the title changes, the id
   doesn't (the id is computed once at create time, not re-derived
   on every read). This is correct: a stable id is a feature. But
   the operator must pick a title they can live with.
3. **Deliverable id is content-addressed.** A 1-character change to
   `content` produces a new id. This is a feature (every deliverable
   is a distinct entity) but it means "save a new version" means
   "create a new deliverable and bump revision on the old one" —
   not "edit the existing JSON in place".
4. **Bindings live inside the Work record, not in their own file.**
   `createOperationalBinding` updates the Work's `binding` field
   and bumps the Work's revision. There is no
   `records/bindings/<id>.json`.
5. **Learning is not persisted.** The operator must invoke
   `deriveWorkLearning` / `deriveClientLearning` when they want to
   see signals. There is no `derived/learning/<workId>.json`.
6. **Feedback is immutable.** The operator cannot edit a feedback
   record after creation. The only way to "correct" a typo is to
   create a new record (with a different id) and accept the
   historical one as a record of the operator's typo. The V1
   surface prefers historical honesty over correction.
7. **The 3-arg `deriveClientLearning` signature is wrong.** The
   correct signature is `(instanceRoot, opts)`. Operator code that
   passes a string as the second arg will silently produce
   non-deterministic `generatedAt` values. This is documented in
   the runbook §2.9 and in the PO8 §G test. (PO8 itself had this
   bug in its own G2 test; it was fixed in CRU0.)
8. **No CLI for product operations.** The only CLI command is
   `creatio-os init`. Everything else is library code. A future
   wave may add a CLI; V1 has none.
9. **No web UI, no TUI.** A real engagement is a Node REPL or a
   script. The closed V1 surface is library-only.
10. **The only Vertical is experimental.** A first pilot that wants
    to use `VERTICAL`-mode binding is using an experimental
    artifact. `DIRECT_CAPABILITIES` is preferred.

The first engagement will produce *operational feedback* on most of
these. That is the right outcome — the closed surface is honest
about what it is, and the feedback is the input to a future
usability wave (not V1, not PO9, not CRU1's job to fix).

---

## 6. Studio content inventory (as it exists today)

`studio/MANIFEST.yaml` declares:

- `layer: studio`, `version: 0.1.0-experimental`, `status: experimental`.
- **Agents** (4 files): `creative-director`, `content-strategist`,
  `multichannel-producer`, `quality-reviewer`. Each agent file is a
  role stub (YAML, with description + responsibilities).
- **Standards** (3 files): `context-grounded`, `evidence-before-assertion`,
  `human-checkpoint-always`. Authored methodology rules.
- **Skills** (4 files, each a `SKILL.md` under
  `studio/skills/<name>/`): `content-strategy-formulation`,
  `creative-direction`, `multichannel-adaptation`, `quality-review`.
  These are the 4 Capability IDs.
- **Context templates** (15 files): 5 brand, 4 strategy, 6
  design-system. Rendered to `domain/canonical-context/<group>/<file>.md`
  on fresh install.

| Artifact | Count | Classification |
|----------|-------|----------------|
| `studio/agents/<name>.agent.yaml` | 4 | **REAL_BUT_INCOMPLETE** — stubs, methodology not authored in body |
| `studio/standards/<name>.md` | 3 | **REAL_BUT_INCOMPLETE** — present, but content is brief |
| `studio/skills/<name>/SKILL.md` | 4 | **REAL_BUT_INCOMPLETE** — present, methodology body is brief |
| `studio/context-templates/<group>/<file>.md` | 15 | **REAL_BUT_INCOMPLETE** — present, body is template-shaped |
| `studio/agents.yaml` (aggregate) | 1 | **PLACEHOLDER** — exists, body is the manifest, not an agents index |
| `studio/workflows/` | (none) | **ABSENT** — no Studio-level workflows in V1 |
| `studio/tools/` | (none) | **ABSENT** — no Studio tools |
| `studio/qa/` | (none) | **ABSENT** — no Studio QA principles |
| `studio/knowledge/` | (none) | **ABSENT** — no Studio knowledge base |

The 4 skills are the *only* real Studio content that the closed V1
capability surface consumes. Everything else is real-and-present but
incomplete. A CRU1 operator using a skill will read the SKILL.md
body and may find the methodology too thin — that is a
**content gap** (CRU1 feedback), not a V1 architecture gap.

---

## 7. Real Capability inventory (as it exists today)

The closed V1 capability surface reads Studio Capability IDs from
`studio/MANIFEST.yaml` `capability_families.skills.files`. There are
**exactly 4** real Studio Capabilities today:

| ID | Source | Status |
|----|--------|--------|
| `content-strategy-formulation` | `studio/skills/content-strategy-formulation/SKILL.md` | **CONTENT_REQUIRED** |
| `creative-direction` | `studio/skills/creative-direction/SKILL.md` | **CONTENT_REQUIRED** |
| `multichannel-adaptation` | `studio/skills/multichannel-adaptation/SKILL.md` | **CONTENT_REQUIRED** |
| `quality-review` | `studio/skills/quality-review/SKILL.md` | **CONTENT_REQUIRED** |

**`REAL_CAPABILITY_STATUS: CONTENT_REQUIRED`** — these IDs exist and
are real, but their *methodology body* is incomplete. A CRU1 binding
that lists one of these will be `CURRENT` (the registry resolves it),
but the operator will discover that the SKILL.md body is too thin
to drive a full Deliverable. That is a content gap, not a V1
architecture gap.

**There are zero `READY` real Capabilities today.** None of the four
SKILL.md bodies contain a complete methodology. None have been
exercised end-to-end in a real engagement.

**There are zero `ARCHITECTURE_BLOCKED` real Capabilities.** The
closed V1 surface can register, list, validate, and resolve all
four. The blocker is content, not architecture.

If CRU1 needs a richer Capability, the right move is to **author
the SKILL.md body** (a content task) or to create a new SKILL.md
in `studio/skills/<name>/` and add it to
`capability_families.skills.files` in the manifest. Neither is a
V1 contract change; both are content edits.

---

## 8. Real Vertical inventory (as it exists today)

There is exactly one Vertical in the tree:

| ID | Path | Version | Status |
|----|------|---------|--------|
| `monthly-content-planning` | `verticals/monthly-content-planning/` | `0.1.0` | `experimental` |

**`VERTICAL_STATUS: EXPERIMENTAL` — NOT a real production Vertical.**

The Vertical's manifest file is
`verticals/monthly-content-planning/manifest.creatio-vertical.json`.
It declares a vertical id, version, status, and (per the manifest
schema) a list of capability files. Its content is experimental;
its presence does not make it part of the V1 closed surface.

**For the first pilot: do NOT use this Vertical.** A
`VERTICAL`-mode binding against `monthly-content-planning` is
binding against an experimental artifact, and the CRU0 directive
explicitly says: **"Do NOT treat monthly-content-planning as
architectural default."** The first pilot should use
`DIRECT_CAPABILITIES`.

A future CRU1+ wave may either (a) graduate
`monthly-content-planning` to a non-experimental status after real
use proves it, or (b) replace it. Either is content + Vertical
evolution, not V1 contract evolution.

---

## 9. Pilot selection criteria

The first CRU1 pilot is a **real client engagement** that exercises
the closed V1 surface end-to-end with **minimum additional
productized layers**. The CRU0 directive calls this out as:

> Strong preferred first pilot: DIRECT_CAPABILITIES / NO Runtime
> required / Human/Claude-assisted execution outside automatic
> runtime / Explicit Deliverable registration / Explicit Review/QA
> / Explicit Feedback / Learning invoked manually.

**The first pilot is a manually-executed engagement.** The
operator (or a human-in-the-loop Claude session) runs each chain
step, makes each decision, records each artifact. No scheduler. No
auto-orchestration. No "the system should…". The V1 surface is
already a recording surface; the pilot is the recording happening
*for real*.

### 9.1 Pilot selection criteria (qualitative)

A good first pilot:

1. **Has a single, well-bounded Work.** One Work, one Deliverable,
   one Review, one QA, one Feedback, Learning invoked once at the
   end. (More is fine; the point is to be able to walk the chain
   end-to-end.)
2. **Uses `DIRECT_CAPABILITIES` mode.** No Vertical. The 4 Studio
   Capabilities (or a subset) are listed by id.
3. **Has clearly-named requirements.** CONTEXT, EVIDENCE, INPUT,
   INSTALLED_PACKAGE — each one with a target and a requiredness.
4. **Has a real but non-sensitive subject.** A real client or a
   public-domain reference. Not the operator's own data unless
   the operator consents. **No Mahnke, no real Creatio client,
   no real brand data.** A public brand, a synthetic-but-plausible
   case, or an internal Creatio team use are all acceptable.
5. **Has a human reviewer.** A real person (not just the operator)
   produces the Review and the QA checks. This is a
   human-in-the-loop system; the loop has to close.
6. **Has feedback-budget.** The pilot should be expected to
   produce 1–3 `createOperationalFeedback` records capturing
   operational friction. The pilot is not "successful" if no
   friction is found; the closed V1 surface is honest, and a
   perfect run means the pilot is too small.
7. **Has a clear stop condition.** The pilot ends when the
   Deliverable is approved, or when the operator calls STOP
   (see §11 CRU1 stop conditions).

### 9.2 Three first-pilot candidates (qualitative evaluation)

The handoff does not select the pilot — that is the user's
decision (CRU1_REQUIRES_EXPLICIT_USER_SELECTION: YES). But three
candidates are pre-evaluated here.

| # | Pilot | Pros | Cons | Suitable? |
|---|-------|------|------|-----------|
| 1 | **Public brand audit** (e.g. a public consumer brand, no real client) | No real-client data risk. Bounded Deliverable. Real source material is publicly available. EVIDENCE + CONTEXT requirements are natural. | The "client" is synthetic; the Review may feel performative. | **YES** — the canonical first pilot. |
| 2 | **Internal Creatio-team use** (Creatio is the client) | Real data is internal; no external sensitivity. The team is a real reviewer. | Mixing Creatio-internal data with the V1 surface risks conflating product operations with platform operations. Requires explicit safety review (see §10). | **YES, with safety review.** |
| 3 | **Pilot of a Vertical** (e.g. one cycle of `monthly-content-planning`) | Exercises the only Vertical. | The Vertical is experimental. The pilot is really a Vertical validation, not a V1 surface validation. | **NO for first pilot.** Suitable as a *second* pilot after the first pilot proves the V1 surface. |

### 9.3 What the first pilot is NOT

- **Not a vertical validation.** The first pilot validates the V1
  *recording* surface. Vertical validation is a separate concern
  and uses the experimental `monthly-content-planning` only as
  test material.
- **Not a multi-Work engagement.** A multi-Work engagement is a
  later wave. The first pilot has 1–3 Works maximum.
- **Not a multi-actor engagement.** V1 is single-author. Multi-
  actor is a future Engagement OS concern, not V1.
- **Not a "let's see if V1 can be used in production for real
  clients" exercise.** V1's contract is closed; that question
  is answered. The pilot is "let's see if a real human can use
  V1 as it is".
- **Not a CRU0 deliverable.** The pilot is CRU1. CRU0 is the
  handoff to make CRU1 possible.

---

## 10. Creatio-as-client safety

**The question:** can the Creatio team use the closed V1 surface
*on the Creatio team itself* as a first pilot? (The Creatio team's
own brand, projects, and records become the engagement data.)

**The answer: yes, with three explicit guardrails.**

1. **Data classification.** Treat Creatio's own data as
   **client-classified** for the duration of the pilot. The pilot
   instance root is not shared, not committed, not pushed, not
   exported. The `.gitignore` for the instance root must include
   `<root>/domain/source-material/`, `<root>/domain/projects/`,
   and `<root>/domain/campaigns/` (the operator-content roots) if
   the instance root is in a git-tracked directory.
2. **Boundary separation.** The Creatio team's pilot engagement
   is run on a **separate** `<root>` from the Creatio platform
   codebase. The platform codebase is `creatio-os-installer/`; the
   pilot root is something like `~/creatio-pilots/creatio-team/`
   — outside the repo.
3. **No platform surface changes from pilot feedback.** Pilot
   feedback (`createOperationalFeedback`) is captured in the
   pilot's `<root>/records/operational-feedback/`. It is *not*
   converted into a V1 contract change. The V1 contract is
   closed. Pilot feedback informs a future wave (usability,
   documentation, content), not V1 itself.

If the Creatio team chooses the second pilot candidate, the
operator must confirm these three guardrails before `creatio-os
init`. The CRU0 handoff does not pre-approve Creatio-as-client —
that is the operator's call.

---

## 11. CRU1 stop conditions

The first pilot **stops** if any of the following occurs. Stopping
is not a failure; it is a CRU1 protocol that funnels observations
back to the right wave (content, usability, architecture).

### 11.1 V1 contract failure (architecture STOP)

If the closed V1 surface rejects a *valid* operator input with a
closed error code that the V1 contract says should accept it, the
pilot stops. Example: `createWork` rejecting a title that
`deriveStableWorkId` would produce. This is an
`ARCHITECTURE_DEFECT` and triggers the PO defect protocol
(stop, report, do not fix in pilot). The handoff back to V1 is
explicit.

### 11.2 V1 contract ambiguity (usability STOP)

If the closed V1 surface accepts a valid input but the operator
cannot tell whether the recorded artifact is correct without
reading the source code, the pilot stops on that step. This is a
`USABILITY_GAP`. The operator records it as a
`createOperationalFeedback` record with `category: 'usability'`
and continues the pilot only after the ambiguity is acknowledged.

### 11.3 V1 contract mismatch (content STOP)

If a closed error code fires on a *valid* operator input, but the
error message is misleading or contradicts the runbook, the pilot
stops on that step. This is a `CONTENT_GAP` (the runbook is the
content, and the runbook is part of CRU0). The fix is a runbook
edit, not a V1 contract change.

### 11.4 Operational budget exhausted (operator STOP)

If the operator cannot complete the chain within the agreed
time/effort budget, the pilot stops. The closed V1 surface has
no SLA; a pilot that takes 8 hours of operator time to walk the
chain once is a *usability finding*, not a defect.

### 11.5 Real-client data leak risk (data STOP)

If at any point the operator realizes the pilot is producing
files that could leak real client data (a real client name, a
real project name, a real brand asset), the pilot stops
immediately. The instance root is moved out of any
non-encrypted, non-private location. The operator files a
`createOperationalFeedback` record with `severity: 'critical'`
on the leaked subject.

### 11.6 What "stop" means

Stopping is **not** deleting the instance root. The instance
root is preserved (with its records) so the operator can resume
or hand it to a future wave. The `creatio-os.json` manifest
state remains `ready` or `ready-needs-repair`. The operator
files a feedback record describing the stop, then either
resumes, restarts, or terminates the pilot.

---

## 12. Constraints that flow from PO8 (the closed gate)

The CRU0 directive extracted these constraints from PO8. They are
not new — they are restatements of the V1 closed surface as
PO8's gate validated them.

- **No new production contracts, modules, or storage roots.**
- **No new Client Instance roots (W3 is the last such wave).**
- **No mutation of PO1–PO8 source files.**
- **No new architectural phase. No "PO9". No "Engagement OS V1".**
  CRU0 is **not** an architecture phase. CRU1 is **not** an
  architecture phase. They are *use* of the existing V1 surface.
- **No UI, no database, no connectors, no automatic orchestration.**
- **No real client data unless the user explicitly selects the
  client and consents (CRU1_REQUIRES_EXPLICIT_USER_SELECTION: YES).**
- **Production diff expected: ZERO. Allowed: CRU0 documentation
  paths only.**
- **If a production change is needed: STOP.** That is a defect
  in V1, not a CRU0 task.

---

## 13. Backup / git practice for the first pilot

The first pilot is a real engagement; the instance root contains
real artifacts. The operator should:

1. **Initialize the instance root outside the creatio-os-installer
   repo.** E.g. `~/creatio-pilots/<pilot-id>/`. The installer repo
   is the V1 codebase; the pilot root is the V1 *use*.
2. **Make the pilot root a git repo itself** (`git init` inside
   the pilot root). Commit after every step. This produces an
   audit trail of the chain in version control.
3. **Add a `.gitignore` to the pilot root** that excludes any
   operator-only content (large source-material files, brand
   assets, screenshots). The closed V1 surface writes only
   JSON; JSON is small and reviewable.
4. **Push the pilot's git repo to a private remote.** No public
   pushes. No shared drives. The pilot is a single-author artifact
   and V1 has no collaboration layer.
5. **Do not push the pilot's git repo to the creatio-os-installer
   remote.** The installer repo is for V1 source code; the pilot
   repo is for V1 use. They never merge.

If the operator forgets step 1 and inits the pilot inside the
installer repo, the next `creatio-os init` will collide. The
operator must move the pilot root out of the installer repo
*before* the next `creatio-os init`.

---

## 14. Real data policy for CRU1

The closed V1 surface does not enforce data classification — it
writes whatever the operator passes. CRU1 inherits that, and the
operator is responsible for the policy.

**Default policy (CRU1):**

- **No real client names** in Work titles, Deliverable titles,
  Feedback observations, or any field that ends up in
  `<root>/records/**`. Use a code name (`acme-co`, `client-001`).
- **No real client data** in EVIDENCE / INPUT requirements unless
  the client has consented. Publicly-available source material is
  acceptable; private client data is not.
- **No real client credentials** in any field. The V1 surface has
  no credential fields, but the operator must not bolt them on
  via Deliverable `content`.
- **No real brand assets** (logos, fonts, photography) in
  `domain/source-material/` or `domain/assets/` unless the brand
  has consented. Synthetic / placeholder assets are fine.
- **Public-domain brands** (Wikipedia-grade references, public
  consumer brands) are acceptable subject matter for a first
  pilot.
- **Internal Creatio-team use** is acceptable subject to §10's
  three guardrails.
- **The user's own data** (the operator's own client work) is
  acceptable subject to the operator's own data-handling policy.

The first pilot's deliverable can name a real brand if and only
if the brand is public-domain or the operator has documented
consent. If in doubt, the pilot uses a code-named subject.

---

## 15. Minimum CRU1 content gaps (operator's pre-flight checklist)

Before the first pilot starts, the operator should confirm the
following content gaps are either (a) accepted as pilot findings,
or (b) filled by a content edit (not a V1 contract change):

- [ ] `studio/skills/content-strategy-formulation/SKILL.md` body
      — is the methodology complete enough to drive a real
      Deliverable? If not, the pilot produces content feedback.
- [ ] `studio/skills/creative-direction/SKILL.md` body — same.
- [ ] `studio/skills/multichannel-adaptation/SKILL.md` body — same.
- [ ] `studio/skills/quality-review/SKILL.md` body — same.
- [ ] `studio/agents/*.agent.yaml` bodies — are the 4 agent role
      descriptions complete enough for a human to know which agent
      is responsible for which skill?
- [ ] `studio/standards/*.md` bodies — are the 3 standards
      present and complete?
- [ ] `studio/context-templates/<group>/<file>.md` bodies — are
      the 15 templates usable for a real client, or are they
      stubs that need the operator to fill in real content?
- [ ] The 15 templates are *rendered* to
      `domain/canonical-context/<group>/<file>.md` on fresh
      install. The rendering is correct; the *content* of the
      templates is the gap.

The CRU0 directive's classification of "REAL_BUT_INCOMPLETE"
matches this list. None of these gaps block the first pilot —
they are expected findings, captured as `createOperationalFeedback`
records.

---

## 16. How CRU0 closes

CRU0 closes when:

1. The runbook exists at
   `CREATIO_OS_PRODUCT_OPERATIONS_V1_RUNBOOK.md`. ✓
2. This handoff document exists at
   `CREATIO_OS_CONTROLLED_REAL_USE_HANDOFF.md`. ✓ (this file)
3. The CRU0 report exists at
   `CREATIO_OS_CRU0_OPERATIONAL_HANDOFF_REPORT.md`. ✓
4. `npm test` is 1548/1548 passing. ✓
5. `run_w1.py` is 34/34 passing. ✓
6. `run_all.py` is 13/13 passing. ✓
7. Zero `__pycache__` / `.pyc` in `resources/creatio-core/`. ✓
8. `src/**` diff is empty. ✓
9. Commit message: `docs(controlled-use): establish V1 operational handoff (CRU0)`.
10. Parent: `9146ad5`. Not amended. Not pushed.

CRU0 does **not**:

- Start CRU1.
- Create a real client instance.
- Push anything to a remote.
- Mutate V1 source files.
- Add a new test, except the 2-line test fix needed to make the
  PO8 baseline pass on a freshly-cloned checkout. (See the CRU0
  report for the test fix details.)

---

## 17. What the user does next

CRU0 ends with:

```
CRU1_REQUIRES_EXPLICIT_USER_SELECTION: YES
NEXT: SELECT_FIRST_CONTROLLED_ENGAGEMENT
STOP.
DO NOT CREATE A REAL CLIENT INSTANCE.
DO NOT START CRU1.
DO NOT PUSH.
```

The user selects the first CRU1 engagement (or declines to start
CRU1 — both are valid outcomes). The closed V1 surface is ready
either way. The CRU0 handoff is the bridge from "the surface is
ready" to "the surface is in controlled use".

---

## 18. Document index

| Doc | Purpose |
|-----|---------|
| `CREATIO_OS_FOUNDATION_V1.md` | Foundation V1 contract (CLOSED) |
| `CREATIO_OS_PRODUCT_OPERATIONS_V1.md` | PO0–PO8 contract (CLOSED) |
| `CREATIO_OS_PO0…PO8_*_REPORT.md` | PO0–PO8 implementation reports |
| `CREATIO_OS_PO8_REAL_USE_READINESS_REPORT.md` | The V1 readiness gate verdict |
| `CREATIO_OS_PRODUCT_OPERATIONS_V1_RUNBOOK.md` | Operator daily-use reference |
| `CREATIO_OS_CONTROLLED_REAL_USE_HANDOFF.md` | This document |
| `CREATIO_OS_CRU0_OPERATIONAL_HANDOFF_REPORT.md` | CRU0 formal report |
| `tests/product-operations/*.test.js` | Closed-surface behavior |
| `studio/MANIFEST.yaml` | Studio layer manifest |
| `verticals/<id>/manifest.creatio-vertical.json` | Vertical manifest(s) |
