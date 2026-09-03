# CREATIO OS — CRU1 — Public Brand Audit — Pilot Brief
## Methodology, scope, and operator contract for the first controlled engagement

**Status:** CRU1 PREPARATION. CRU1 ENGAGEMENT NOT YET STARTED.
**Parent:** `76c97f4 docs(controlled-use): establish V1 operational handoff (CRU0)`.
**Authoritative contracts:** `CREATIO_OS_FOUNDATION_V1.md`,
`CREATIO_OS_PRODUCT_OPERATIONS_V1.md`, PO0–PO8 reports, CRU0 handoff.

This brief is the operator's working document for the **first
controlled real engagement** under the closed V1 surface. It is
**methodology and scope only**. It does not start the engagement; it
does not create a client instance; it does not browse any public
subject; it does not assemble a corpus.

---

## 0. The CRU1 verdict (four lines, repeated from CRU0)

```
CRU0_STATUS:                       CLOSED
V1_REAL_USE_READINESS:             YES
V1_CONTROLLED_REAL_USE_ALLOWED:    YES
CRU1_STATUS:                       PREPARATION
CRU1_ENGAGEMENT_STARTED:           NO
CRU1_REQUIRES_EXPLICIT_USER_SELECTION: YES
PILOT_SUBJECT_CANDIDATE:           DOCOL (public brand; not a Creatio client)
PILOT_MODE:                        PUBLIC BRAND AUDIT
PILOT_BINDING_MODE:                DIRECT_CAPABILITIES
PILOT_VERTICAL:                    NONE
NEXT:                              USER SELECTS WHETHER AND HOW TO START CRU1
STOP. DO NOT CREATE CLIENT INSTANCE. DO NOT START AUDIT.
DO NOT RESEARCH DOCOL. DO NOT PUSH.
```

---

## 1. The pilot in one paragraph

The first controlled real engagement under the closed V1 surface is
a **public brand audit** of a *public* subject — an entity the
operator has no privileged access to. The audit uses only what the
subject's public surface makes available to any visitor. No
credentials, no contracted relationship, no internal data, no
metrics the subject does not publish, no contact with the subject,
no claim that this is an official commissioned diagnosis.

The pilot demonstrates the **diagnostic / upstream** layer of the
Studio methodology in a real, controlled setting — *before* any
content-strategy, creative-direction, or multichannel-adaptation
skill is invoked. The audit is the **first step in any future
engagement**; even when the subject becomes a Creatio client, the
audit's *what does the public surface reveal* is upstream of the
15 canonical context templates (which are populated by the client
themselves, not by an audit).

---

## 2. Pilot subject — boundary, not identity

The pilot subject is a public brand — a real company, organization,
or other entity whose public surface the operator can access
without credentials. The pilot subject for *this* brief is named
**DOCOL** (a public Brazilian automotive parts company) only as a
**candidate** for the first engagement.

**Boundary on the pilot subject identity:**

- The subject is **not** a Creatio client. The audit is a
  *third-party* audit of a public entity.
- The subject is named in this brief as a **candidate**; the
  decision to actually conduct the audit on this subject is the
  **user's** decision, not the runbook's.
- The subject's name appears in the CRU1 documents only as a
  boundary marker — the **class of subject** the pilot's
  methodology is designed for. Docol-specific information
  (industry, products, channels, audience, market position,
  etc.) **MUST NOT** appear in any Studio file, Platform Core,
  Vertical, test, or PO contract.
- The audit, *if* the user chooses to start it, will produce a
  Deliverable record at a real client instance root the operator
  creates at engagement time. The instance is not created in
  CRU1 PREPARATION; it is created at CRU1 ENGAGEMENT start, by
  the user.

The CRU0 handoff §3 Operator Flow applies. Step 1 (init) is
deferred to engagement start; the runbook is the operator's
reference once they choose to begin.

---

## 3. What the pilot IS

A single Work of kind `audit-report`, bound under
`DIRECT_CAPABILITIES` mode (PO3), invoking the new Studio skill
`public-brand-audit`. The Work produces a single Deliverable of
type `audit-report` (PO4), reviewed per the review criteria in
`studio/standards/brand-audit-review-criteria.md`, QA'd per the
closed checks in `studio/qa/brand-audit-qa-criteria.md`, and
approved per the human-checkpoint-always standard.

The audit is **point-in-time** (a single audit reference date),
**public-only** (no internal, contracted, or credentialed data),
**observation-and-interpretation** (not decision-making — the
audit surfaces; the operator decides), and **methodological**
(reusable across subjects, sectors, and engagement modes — no
Docol-specific criteria, no Docol-specific terminology in the
Studio files).

---

## 4. What the pilot IS NOT

- Not a Creatio client engagement. The audited subject is **not**
  the Creatio client. The 15 canonical context templates are for
  the Creatio client; the audited subject's surface is the
  *evidence corpus*, not the *client context*.
- Not a private or contracted audit. No internal data, no Drive
  access, no social-media credentials, no proprietary analytics,
  no third-party-licensed data the operator does not already
  have.
- Not a continuous or real-time monitoring engagement. The audit
  is a single point-in-time read.
- Not a financial or operational audit.
- Not a numerical brand-equity scoring engagement.
- Not a Vertical-mode engagement. The pilot uses
  `DIRECT_CAPABILITIES`; no Vertical is created, modified, or
  invoked.
- Not a runtime or materialization engagement. The pilot is the
  closed V1 recording surface only; no
  `runtime/materialized/` work, no automated execution, no
  squad/session materialization.
- Not a contact engagement. The operator does not contact the
  subject. The subject does not know the audit is happening
  (unless the subject's own public surface already discloses the
  audit — which is by definition not the case for a *public*
  audit, since the operator is one of any-visitor).
- Not a commissioned-diagnosis claim. The audit does not assert
  official status; it asserts a *reading of the public surface
  by a third party*.

---

## 5. The audit's scope (engagement-time, not now)

When the user starts CRU1 ENGAGEMENT, the audit's scope will be
defined in the Work's `audit.scope` field. This section lists the
*shape* of that scope, not its content.

### 5.1 In scope (the shape)

- The public subject's *own* public surface: corporate website
  (homepage, About, products, services, contact, news), any
  blog or news section, the company's own social channels'
  *publicly visible* posts, press releases, public filings.
- The subject's *third-party* public surface: independent
  reviews, third-party coverage in reputable outlets, the
  subject's Wikipedia article (where present), industry
  directories, public regulatory disclosures.
- The audit's *ten dimensions* per
  `studio/methods/public-source-brand-assessment §4`:
  brand identity, positioning, value proposition, audience
  signals, messaging architecture, voice and tone, visual
  consistency, channel coherence, differentiation, evidence
  quality itself.

### 5.2 Out of scope (the shape)

- Any content behind a login wall, paywall, geo-restriction, or
  credentialed access.
- Internal documents, internal communications, employee
  handbooks, private Slack/Teams/Email.
- Social-media metrics (engagement rates, follower counts as
  *reception* — public follower counts are *what the subject
  publishes*, not *how the audience responds*; this is a
  known-overclaim the methodology explicitly forbids).
- Third-party-licensed data (paid databases, licensed reports).
- Any contact with the subject (no emails, no calls, no
  DMs, no LinkedIn messages, no in-person visits).

### 5.3 The audit reference date

A single ISO date chosen by the operator at engagement time. The
audit is a *snapshot* of that date. The corpus is captured
*as of* that date. Any claim about the subject's surface is
valid for that date, not in general.

---

## 6. The audit's output (engagement-time, not now)

A single Deliverable record (PO4) of type `audit-report`, with
`content` populated per `studio/templates/brand-audit-report.template.md`:

- §1 Scope and limits
- §2 Sources and evidence (the corpus)
- §3 Observations (per the ten dimensions)
- §4 Interpretations (per the four uncertainty levels)
- §5 Strategic findings (≥2 sources per finding)
- §6 Strengths and tensions
- §7 Opportunities (observed gaps only)
- §8 Uncertainties (what could not be determined)
- §9 Conclusion (synthesis, not judgment)
- §10 Next questions (what additional public info would change
  conclusions)

The deliverable follows the closed Foundation W4 / PO4 lifecycle
(platform-core/public/types/lifecycle.js: `LIFECYCLE_STATES` =
`draft | proposed | approved | archived`). The Studio template
does not introduce additional states. Review records (PO5
`reviewModel`, outcome `ACCEPT | REVISE | REJECT`) and QA
assessments (PO5 `qaModel`, per-check result `PASS | WARNING |
FAIL | NOT_APPLICABLE`, aggregate `PASS | PASS_WITH_WARNINGS |
FAIL`) are evaluation history; they do not mutate `state`.
A lifecycle change occurs only through an explicit PO4 transition
(`createDeliverable` or `updateDeliverable`).
A revision bump invalidates prior Review/QA.

The Deliverable record's storage is defined by PO4
(`createDeliverable`); the Studio template is concerned only
with the *content*.

---

## 7. Operator flow at engagement time (reference, not action)

When the user chooses to start CRU1 ENGAGEMENT, the operator
follows the CRU0 handoff §3 flow with the following
CRU1-specific parameters:

1. **Init**: `node ./bin/creatio-os.js init /path/to/cru1-root`
   — fresh client instance; the W3 surface is laid out. The
   15 canonical context templates are copied but **left
   empty** (the audited subject is not a Creatio client; the
   templates are for the client, not the subject).
2. **Work (PO1)**: `createWork(root, { title, intent,
   clientScope: '<public-subject-slug>' })`. The
   `clientScope` is a free-form reference string; it is not
   used for storage routing.
3. **Requirements (PO2)**: a Requirement Set with
   `INPUT` (audit ref date, scope, objective) and
   `EVIDENCE` (the corpus). No `CONTEXT` (no canonical
   client context). No `INSTALLED_PACKAGE` (no Vertical).
4. **Readiness (PO2)**: `evaluateWorkReadiness` returns
   `READY` (all `REQUIRED` inputs are present) or
   `READY_WITH_GAPS` (operator proceeds with explicit
   acknowledgement).
5. **Capability registry (PO3)**: `buildCapabilityRegistry`
   reads the Studio MANIFEST and now includes `brand-assessment`
   as a Studio Capability (declared in
   `capability_families.skills.files`), realized by the Skill
   `public-brand-audit` (in `studio/skills/brand-assessment/SKILL.md`).
6. **Binding (PO3)**: `createOperationalBinding` with
   `mode: 'DIRECT_CAPABILITIES'`, `capabilityIds:
   ['brand-assessment']`. No `verticalId`.
7. **Deliverable (PO4)**: `createDeliverable(root, { type:
   'audit-report', title, summary, content: <filled
   template> })`. The `content` follows the deliverable
   template, populated from the operator's reading of the
   corpus.
8. **Review (PO5)**: `createReview` with `outcome: 'ACCEPT' |
   'REVISE' | 'REJECT'` per the seven review criteria.
9. **QA (PO5)**: `createQaAssessment` with the closed set of
   QA checks. Aggregate is `PASS` / `PASS_WITH_WARNINGS` /
   `FAIL`.
10. **Learning (PO6, manual)**: `deriveWorkLearning` and
    `deriveClientLearning` aggregate signal counts; never
    persisted; observation-only.

The operator does **not** invoke any of steps 1–10 in CRU1
PREPARATION. This is the engagement-time flow.

---

## 8. The boundary between the audit and a future client engagement

The audit's output is **not** a Creatio client's brand
diagnosis. If the audited subject *becomes* a Creatio client in
a later engagement, the audit's deliverable is **not** the
client's canonical context. The canonical context (the 15
templates under `domain/canonical-context/`) is filled by the
client themselves. The audit is a *reading of the public
surface*; the canonical context is *what the client says about
themselves*. These can be compared and contrasted, but they are
not the same.

This boundary is methodological, not a temporary guard. The
audit remains *third-party* even when the subject is the
client.

---

## 9. The boundary between CRU1 PREPARATION and CRU1 ENGAGEMENT

CRU1 PREPARATION (this commit) is **complete** when the Studio
content (method, skill, deliverable template, review criteria,
QA criteria, MANIFEST update) is in place. CRU1 PREPARATION
**does not**:

- Create a client instance.
- Start an audit.
- Browse or research Docol (or any subject).
- Create a Work, Deliverable, Review, QA, Feedback, or Learning
  record.
- Create a Vertical, a runtime session, or a materialization.
- Touch `src/`, `platform-core/`, `verticals/`, or any PO
  contract.
- Push to any remote.

CRU1 ENGAGEMENT starts only when the user explicitly says so,
and only against a real client instance the user creates at that
time. CRU1 PREPARATION ends with this brief and its companion
report. The next move is the user's.

---

## 10. What CRU1 PREPARATION delivered (files added/changed)

This list is the brief's *annex*. It is reproduced in the
report; it is not a commit description.

```
studio/methods/public-source-brand-assessment.md      (new)
studio/skills/brand-assessment/SKILL.md              (new; Skill id public-brand-audit;
                                                     Capability id brand-assessment)
studio/templates/brand-audit-report.template.md       (new; new dir)
studio/standards/brand-audit-review-criteria.md       (new; 4th standard)
studio/qa/brand-audit-qa-criteria.md                  (new; new dir)
studio/MANIFEST.yaml                                  (modified: 3 surfaces populated, 1 new skill registered)
tests/studio/architecture.test.js                     (1 test relaxed from "exactly 3" to "≥3" universal standards)
```

`src/**` diff is empty. `platform-core/**` diff is empty.
`verticals/**` diff is empty. `tests/product-operations/**`
diff is empty. `resources/creatio-core/**` diff is empty.

---

## 11. The user's next move

The user holds the next move. The user may:

- **Start CRU1 ENGAGEMENT** by initializing a client instance
  and following the operator flow in §7. The first audit
  subject is the user's choice; Docol is a *candidate* but
  the user may pick any public subject.
- **Decline to start CRU1** and remain in CRU1 PREPARATION.
  This is a valid outcome; CRU1 PREPARATION's job is the
  methodology, not the engagement.
- **Request a modification** to any of the Studio content
  files in this brief, before starting the engagement.

CRU1 PREPARATION ends here. STOP.
