# Creatio OS — Product Operations V1 — Runbook
## Operator daily-use reference (closed V1 surface)

**Status:** PO1–PO8 closed. `9146ad5` is the V1 reference commit.
**Audience:** Operator running a real client engagement under CRU1 against the closed V1 surface.
**This is NOT an architecture document.** It is a *what to do, in what order, with which function, against which path* reference. Architecture lives in `CREATIO_OS_PRODUCT_OPERATIONS_V1.md` and the PO0–PO8 reports.

---

## 0. Mental model (one screen)

A client instance root is a directory laid out by `init.js`:

```
<root>/
  instance.json                 # technical metadata
  client-identity.json          # business identity (slug, name, brand)
  domain/
    works/<workId>.json         # PO1
    canonical-context/...       # 15 templates
    source-material/, projects/, campaigns/, assets/, references/, channels/, memory/
  records/
    deliverables/<id>.json      # PO4
    reviews/<id>.json           # PO5
    qa/<id>.json                # PO5
    operational-feedback/<id>.json  # PO6
  managed/, intake/, derived/, runtime/
```

Every product operation is a *chain call* against `<root>`: the operator creates
a Work, validates requirements, evaluates readiness, resolves capabilities
(optionally via a Vertical), creates a binding, creates a Deliverable, reviews
it, runs QA, records feedback, and (manually) invokes Learning. All chain
state is on disk as JSON; there is **no runtime**, **no database**, **no
auto-orchestration**.

---

## 1. Initialize a client instance (one-time)

```bash
node ./bin/creatio-os.js init /path/to/client-root
```

This runs the wizard, scaffolds the W3 surface (6 generic roots + 8 domain
subroots), writes `instance.json` + `client-identity.json`, copies the 15
canonical context templates into `domain/canonical-context/`, and installs
the managed install model.

**Re-init on a partially-initialized project:** the resume path picks up
from the saved state.

**Re-init on a fully-initialized project:** the `already-initialized`
short-circuit fires. The runbook expects the operator to *not* re-init.

---

## 2. The closed V1 chain (per Work)

For each client engagement unit (a Work), the operator walks the chain
manually. The functions below are exported by `src/product-operations/`
and accept `(instanceRoot, …)`.

### Step 1 — Create a Work (`PO1`)

```js
import { createWork, getWork, listWorks, transitionWork, updateWork,
         deriveStableWorkId, isValidWorkId, WORK_STATES } from '…/product-operations/workModel.js';

const work = await createWork(instanceRoot, {
  title: 'Brand audit — Acme Co',
  intent: 'Initial brand audit covering positioning, voice, and visual identity.',
  clientScope: 'acme-co',
  // No `id` — deriveStableWorkId is used unless you pass one.
});
// work.id  -> e.g. 'brand-audit-acme-co'
// work.status -> 'planned'
// work.revision -> 1
// File: <root>/domain/works/<workId>.json
```

**Operator decision points:**
- The title is the only thing that becomes the work id slug. Pick a stable,
  human-readable title; the id is what you'll quote everywhere else.
- `clientScope` is a free-form string for human reference. It is not used
  for storage routing or isolation (per-instance isolation is enforced by
  `<root>`, not by `clientScope`).

### Step 2 — Define Requirements (`PO2`)

```js
import { validateRequirement, validateRequirementSet,
         deriveRequirementId, REQUIREMENT_KINDS, REQUIREMENT_REQUIREDNESS,
         REQUIREMENT_SOURCES } from '…/product-operations/requirementModel.js';
```

Requirement kinds: `CONTEXT` (canonical-context files to read),
`EVIDENCE` (existing source material to consult), `INPUT` (caller-supplied
data), `INSTALLED_PACKAGE` (a Vertical / external package requirement).

Requiredness: `REQUIRED` | `RECOMMENDED`.
Sources: `WORK` | `CAPABILITY` | `VERTICAL` | `CALLER`.

`validateRequirement(req)` returns the normalized shape (with `id`).
`validateRequirementSet([...])` accepts an array and returns the
normalized array — does **not** throw on `INVALID` kinds. The Work itself
will fail readiness if a `REQUIRED` requirement cannot be satisfied.

### Step 3 — Evaluate Readiness (`PO2`)

```js
import { evaluateWorkReadiness, READINESS_STATES } from '…/product-operations/readiness.js';

const result = await evaluateWorkReadiness({
  instanceRoot, workId, requirements, inputs, verticalAdapter: null,
});
// result.status ∈ { READY, READY_WITH_GAPS, BLOCKED }
// result.gaps  -> array of human-readable blockers
// result.satisfied -> array of satisfied requirement ids
```

`READINESS_STATES` is the **closed three-state** set. PO2 readiness is
deterministic and frozen — same inputs always produce the same output.

### Step 4 — Resolve Capabilities (`PO3`)

```js
import { buildCapabilityRegistry, getCapabilitiesForVertical,
         getCapabilityEntry, getVerticalsRealizingCapability,
         CAPABILITY_KINDS, CAPABILITY_AVAILABILITY } from '…/product-operations/capabilityRegistry.js';

const registry = await buildCapabilityRegistry({
  instanceRoot,        // required
  verticalManifests,   // optional array; if absent, Studio-only
  options: {},
});
// registry.byName        -> Map<capabilityName, entry>
// registry.byVertical    -> Map<verticalId, capabilities[]>
// registry.studioIds     -> 4 Studio Capability IDs
// registry.verticalIds   -> 0+ Vertical Capability IDs
```

`CAPABILITY_AVAILABILITY` is `DECLARED | REALIZED | UNAVAILABLE`.
`STUDIO_CAPABILITY_FAMILY = 'skills'`. The 4 Studio IDs are read from
`studio/MANIFEST.yaml` (capability_families.skills.files, basenames
without `/SKILL.md`).

### Step 5 — Create an Operational Binding (`PO3`)

```js
import { createOperationalBinding, evaluateBindingFreshness,
         OPERATIONAL_BINDING_MODES, OPERATIONAL_BINDING_FRESHNESS,
         deriveBindingId } from '…/product-operations/operationalBinding.js';
```

Modes: `DIRECT_CAPABILITIES` (operator-chosen caps) | `UNBOUND` (zero
caps) | `VERTICAL` (one verticalId, vertical's caps auto-resolved).

**For the first pilot: prefer `DIRECT_CAPABILITIES`.** No Vertical is
required. The binding is a JSON record under `domain/works/<workId>.json`
(revision 1) — there is no separate `bindings/<id>.json` file in V1.

```js
const binding = await createOperationalBinding({
  workId: work.id,
  mode: 'DIRECT_CAPABILITIES',
  capabilityIds: ['content-strategy-formulation', 'creative-direction'],
  verticalId: null,
  sourceScope: 'default',
  createdAt: new Date().toISOString(),
  registry,                // passed for freshness evaluation
  candidateList: null,
  options: {},
});
// binding.freshness ∈ { CURRENT, STALE, INVALID }
```

`HYBRID_NOT_SUPPORTED` is thrown if `capabilityIds` and `verticalId` are
both non-empty.

### Step 6 — Create a Deliverable (`PO4`)

```js
import { createDeliverable, getDeliverable, listDeliverables, updateDeliverable,
         transitionDeliverable, deriveStableDeliverableId, isValidDeliverableId,
         DELIVERABLE_LIFECYCLE_STATES, DELIVERABLE_TRANSITIONS } from '…/product-operations/deliverableModel.js';

const deliv = await createDeliverable(instanceRoot, {
  workId: work.id,
  type: 'audit-report',          // e.g. 'audit-report', 'naming-proposal', 'content-plan'
  title: 'Brand audit report — Acme Co',
  summary: 'Findings + recommendations across positioning, voice, visual identity.',
  content: { ... },              // any structured payload; the model does not interpret it
});
// deliv.id         -> stable, content-addressed
// deliv.revision   -> 1
// deliv.status     -> 'draft'
// File: <root>/records/deliverables/<id>.json
```

`DELIVERABLE_LIFECYCLE_STATES` is closed (`draft → review → approved →
archived`, with `revision_requested` as a `review → draft` branch).
`updateDeliverable` bumps `revision`. `transitionDeliverable` enforces
`DELIVERABLE_TRANSITIONS`. A revision bump invalidates any existing
Review/QA against the old revision (they evaluate to `STALE`).

### Step 7 — Review + QA (`PO5`)

```js
import { createReview, getReview, listReviews, evaluateReviewFreshness,
         evaluateFreshnessForReview, REVIEW_OUTCOMES, REVIEW_ERROR_CODES } from '…/product-operations/reviewModel.js';

import { createQaAssessment, getQaAssessment, listQaAssessments, evaluateQaFreshness,
         aggregateQaChecks, QA_AGGREGATES, QA_CHECK_RESULTS, QA_ERROR_CODES } from '…/product-operations/qaModel.js';
```

**Review:**

```js
const review = await createReview(instanceRoot, {
  deliverableId: deliv.id,
  workId: work.id,
  outcome: 'ACCEPT',   // or 'REVISE' | 'REJECT'
  notes: '…',
  reviewer: 'operator',
});
// File: <root>/records/reviews/<id>.json
```

**QA (with closed aggregation):**

```js
const qa = await createQaAssessment(instanceRoot, {
  workId: work.id,
  deliverableId: deliv.id,
  checks: [
    { id: 'evidence-coverage', result: 'PASS', message: '…' },
    { id: 'voice-consistency', result: 'WARNING', message: '…' },
    { id: 'completeness', result: 'PASS', message: '…' },
  ],
});
// aggregateQaChecks(checks) -> PASS | PASS_WITH_WARNINGS | FAIL
// File: <root>/records/qa/<id>.json
```

**Freshness (always re-evaluated, never mutated):**

```js
const f = await evaluateReviewFreshness(instanceRoot, review.id);
// f.freshness ∈ { CURRENT, STALE, INVALID }
```

If a Deliverable's revision was bumped after the review was written, the
review is `STALE`. Re-create a review against the new revision.

### Step 8 — Record Operational Feedback (`PO6`)

```js
import { createOperationalFeedback, getOperationalFeedback, listOperationalFeedbacks,
         isValidFeedbackId, FEEDBACK_ID_REGEX, FEEDBACK_ERROR_CODES } from '…/product-operations/feedbackModel.js';

const fb = await createOperationalFeedback(instanceRoot, {
  workId: work.id,
  deliverableId: deliv.id,
  category: 'process',        // free-form
  severity: 'info',           // free-form
  observation: 'Wizard output could surface the slug earlier.',
  // No `id` unless you pass one; ids must satisfy FEEDBACK_ID_REGEX.
});
// File: <root>/records/operational-feedback/<id>.json
```

**Feedback is immutable.** No update path. Duplicates by id throw
`CREATIO_OS_FEEDBACK_ALREADY_EXISTS`.

### Step 9 — Invoke Learning (manual) (`PO6`)

```js
import { deriveWorkLearning, deriveClientLearning,
         LEARNING_SIGNAL_KINDS } from '…/product-operations/learningModel.js';

const workL = await deriveWorkLearning(instanceRoot, work.id, { now: fixedNow });
const clientL = await deriveClientLearning(instanceRoot, { now: fixedNow });
// Both return aggregate signal counts; never persisted; read-only.
```

**CRITICAL signature detail:** `deriveClientLearning` takes **2 args**
(`instanceRoot, opts`). The historical 3-arg form (`root, clientId, opts`)
is wrong and silently produced non-deterministic `generatedAt` values.
Use the 2-arg form.

Learning never writes to `records/`, never creates `derived/learning/`,
and the output carries no `algorithmVersion`, `recommendation`, `score`,
or `confidence`. It is observation-only.

---

## 3. Day-to-day queries

```js
import { listWorks } from '…/product-operations/workModel.js';
import { listDeliverables, listReviews, listQaAssessments, listOperationalFeedbacks } from '…';
const works = await listWorks(instanceRoot, { state: 'in_progress' });
const delivs = await listDeliverables(instanceRoot, { filters: { workId } });
```

All `list*` functions return arrays sorted deterministically. All `get*`
functions either return the parsed record or throw a closed error code.

---

## 4. Closed error codes (quick lookup)

Every error thrown by the closed surface carries a `.code` that is one
of these closed sets:

- `WORK_ERROR_CODES` — `WORK_ID_INVALID`, `WORK_NOT_FOUND`, `WORK_CORRUPT_RECORD`, `WORK_INVALID_TRANSITION`, `WORK_REVISION_CONFLICT`, `WORK_TERMINAL_STATE`.
- `REQUIREMENT_ERROR_CODES` — `REQUIREMENT_INVALID` (the only kind failure).
- `READINESS_ERROR_CODES` — see source.
- `CAPABILITY_ERROR_CODES` — see source.
- `CAPABILITY_REGISTRY_ERROR_CODES` — see source.
- `OPERATIONAL_BINDING_ERROR_CODES` — `OPERATIONAL_BINDING_HYBRID_NOT_SUPPORTED`, `OPERATIONAL_BINDING_INVALID_MODE`, `OPERATIONAL_BINDING_VERTICAL_REQUIRED`, `OPERATIONAL_BINDING_CAPABILITIES_REQUIRED`.
- `DELIVERABLE_ERROR_CODES` — see source.
- `REVIEW_ERROR_CODES` — `REVIEW_INVALID_TARGET`, `REVIEW_INVALID_OUTCOME`, etc.
- `QA_ERROR_CODES` — see source.
- `FEEDBACK_ERROR_CODES` — `FEEDBACK_ALREADY_EXISTS`, `FEEDBACK_INVALID_ID`, etc.

When a function throws, the **error code is the only stable thing to
assert against**. The human-readable `message` is a debugging aid, not
a contract.

---

## 5. Closed enums (quick lookup)

```
REQUIREMENT_KINDS              = ['CONTEXT', 'EVIDENCE', 'INPUT', 'INSTALLED_PACKAGE']
REQUIREMENT_REQUIREDNESS       = ['REQUIRED', 'RECOMMENDED']
REQUIREMENT_SOURCES            = ['WORK', 'CAPABILITY', 'VERTICAL', 'CALLER']
CAPABILITY_KINDS               = ['WORK', 'CAPABILITY', 'VERTICAL', 'CALLER']
CAPABILITY_AVAILABILITY        = ['DECLARED', 'REALIZED', 'UNAVAILABLE']
CAPABILITY_EXECUTABLE_AVAILABILITY = ['REALIZED']
OPERATIONAL_BINDING_MODES      = ['DIRECT_CAPABILITIES', 'UNBOUND', 'VERTICAL']
OPERATIONAL_BINDING_FRESHNESS  = ['CURRENT', 'STALE', 'INVALID']
REVIEW_OUTCOMES                = ['ACCEPT', 'REVISE', 'REJECT']
QA_AGGREGATES                  = ['PASS', 'PASS_WITH_WARNINGS', 'FAIL']
QA_CHECK_RESULTS               = ['PASS', 'WARNING', 'FAIL', 'NOT_APPLICABLE']
READINESS_STATES               = ['READY', 'READY_WITH_GAPS', 'BLOCKED']
WORK_STATES                    = ['planned', 'in_progress', 'completed', 'cancelled', 'archived']
DELIVERABLE_LIFECYCLE_STATES   = ['draft', 'review', 'revision_requested', 'approved', 'archived']
LEARNING_SIGNAL_KINDS          = 11 closed kinds (see source)
```

---

## 6. The "no runtime" rule (operator's mental guardrail)

**There is no `runtime/materialized/` automatic execution in V1.** The
directory exists on disk but is empty. The operator (or a future W12+
materializer, not in V1) writes there. PO1–PO6 are *recording* layers,
not *executing* layers. Every step in §2 is a synchronous function call
that returns or throws. No background jobs, no schedulers, no daemons.

If a CRU1 task says "the system should auto-…", that is a **CRU1
observation** to log via `createOperationalFeedback`. It is not a defect
in V1. The closed V1 surface is correct as-is.

---

## 7. Storage authority (quick lookup)

| Layer | Owns | Test (where asserted) |
|-------|------|------------------------|
| PO1 Work | `domain/works/<workId>.json` | `po8RealUseReadiness.test.js` §D1 |
| PO4 Deliverable | `records/deliverables/<id>.json` | §D2 |
| PO5 Review | `records/reviews/<id>.json` | §D3 |
| PO5 QA | `records/qa/<id>.json` | §D4 |
| PO6 Feedback | `records/operational-feedback/<id>.json` | §D5 |
| PO6 Learning | (none) | §D6 |

If the operator finds a record file in a *non-owned* location, the
production code has a defect. Stop and report (do not delete; the file
is evidence).

---

## 8. Anti-centrality check (operator's smell test)

The closed V1 surface does not mention Instagram, Facebook, LinkedIn,
Post, Caption, Feed, Logo, Naming, Website, Brand-diagnosis, or
monthly-content-planning. If a CRU1 chain or feedback item refers to
any of these, it is **not** a V1 surface concern — it is an operator's
domain observation. Capture it in `domain/canonical-context/<group>/<file>.md`
or in a Feedback record's `observation` field.

`monthly-content-planning` is the only Vertical that exists today, and
it is `experimental`. The first pilot should use `DIRECT_CAPABILITIES`
and explicitly **not** use this Vertical.

---

## 9. Three things the runbook does not cover

- **Real client engagement selection (CRU1).** That is decided by the
  user, not by the runbook. The handoff doc §Pilot Selection lists
  the criteria.
- **Studio methodology.** The runbook is about the V1 *recording*
  surface. Studio skills are *content* the operator may consume when
  authoring a Deliverable; they are not the V1 surface.
- **Vertical-specific state machines.** The only Vertical in V1 is
  `monthly-content-planning` and is experimental. Its state machine
  is not part of the V1 closed surface; consult its own docs if used.

---

## 10. Where to get help

- `CREATIO_OS_PRODUCT_OPERATIONS_V1.md` — the closed contract surface.
- `CREATIO_OS_PO0…PO8_*_REPORT.md` — the implementation reports.
- `CREATIO_OS_PO8_REAL_USE_READINESS_REPORT.md` — the V1 readiness gate
  verdict (`CONTROLLED_REAL_USE_ALLOWED: YES`).
- `CREATIO_OS_CONTROLLED_REAL_USE_HANDOFF.md` — the CRU0 handoff
  document (this runbook's parent).
- `tests/product-operations/*.test.js` — closed-surface tests are
  authoritative for behavior. If a test fails, that is a defect.
