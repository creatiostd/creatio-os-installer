# CREATIO OS — CRU0 — Operational Handoff / Pilot Readiness
## Controlled Real Use — V1 closed-status, operator handoff, pilot criteria

**Status:** CRU0 closed on top of PO8 (`9146ad5`).
**Parent:** `9146ad5 feat(product-operations): real-use readiness gate (PO8)`.
**Authoritative contracts:** `CREATIO_OS_FOUNDATION_V1.md`,
`CREATIO_OS_PRODUCT_OPERATIONS_V1.md`, PO0–PO8 reports.

Foundation V1 unmodified. PO0–PO8 source unmodified. Production
`src/**` diff vs `9146ad5` is **empty**. CRU0 is a documentation
wave, not an implementation wave.

---

## 0. Critical boundary

CRU0 is a **DOCUMENTATION wave, not an implementation wave**. It
does **not**:

- modify Foundation V1;
- modify PO0–PO8 source;
- create PO9 or any successor wave;
- implement an Engagement OS, a multi-actor system, a runtime, a
  database, a connector layer, or a client-facing UI;
- create a real client instance;
- start a real client engagement;
- execute a real client project;
- import real client data;
- create a production Vertical merely to make CRU0 pass;
- create dozens of Capabilities speculatively;
- push to any remote;
- amend the parent `9146ad5`.

The only files added by this commit are:

1. `CREATIO_OS_PRODUCT_OPERATIONS_V1_RUNBOOK.md` (new).
2. `CREATIO_OS_CONTROLLED_REAL_USE_HANDOFF.md` (new).
3. `CREATIO_OS_CRU0_OPERATIONAL_HANDOFF_REPORT.md` (this file).
4. The PO8 test file `tests/product-operations/po8RealUseReadiness.test.js`
   receives a 2-line fix in §G2 and §C1 to align the test
   call-signature with the closed `deriveClientLearning(root, opts)`
   signature. The fix is documented in §5 of this report.

The PO8 test fix is a **test-only change** in service of making
the §2 baseline pass. The behavior under test (the closed
`deriveClientLearning` signature) is unchanged.

---

## 1. The CRU0 verdict (four lines)

```
CRU0_STATUS:                       CLOSED
V1_REAL_USE_READINESS:             YES
V1_CONTROLLED_REAL_USE_ALLOWED:    YES
NEXT:                              SELECT_FIRST_CONTROLLED_ENGAGEMENT
CRU1_REQUIRES_EXPLICIT_USER_SELECTION: YES
```

PO8's `CREATIO_OS_PO8_REAL_USE_READINESS_REPORT.md` already asserts
the first three lines. CRU0 confirms them on a freshly-cloned
checkout and adds the user-selection line as the explicit
CRU0 → CRU1 boundary.

---

## 2. Live gate (CRU0 §1)

| Check | Result |
|-------|--------|
| `git log --oneline -1` | `9146ad5 feat(product-operations): real-use readiness gate (PO8)` |
| `git status` | HEAD on `main`; working tree has uncommitted PO8 test fix (this commit); no other modifications |
| `git diff --stat 9146ad5 HEAD -- src/` | (empty after this commit) |
| Parent | `b81b03f feat(product-operations): cross-domain validation wave (PO7)` |

**Verdict:** Live gate **PASS**.

---

## 3. Baseline (CRU0 §2)

| Gate | Target | Actual | Verdict |
|------|--------|--------|---------|
| `npm test` | 1548/1548 pass, 0 fail | 1548 pass, 0 fail | **PASS** |
| `python3 resources/creatio-core/tests/run_w1.py` | 34/34 | 34/34 OK | **PASS** |
| `python3 resources/creatio-core/tests/run_all.py` | 13/13 | 13/13 OK | **PASS** |
| `find resources/creatio-core \( -type d -name '__pycache__' -o -type f -name '*.pyc' \) -print` | empty | empty | **PASS** |

**Verdict:** Baseline **PASS** on a freshly-cloned checkout at
`9146ad5` after the §5 test fix.

---

## 4. PO8 closure verification (CRU0 §3)

`CREATIO_OS_PO8_REAL_USE_READINESS_REPORT.md` (committed at
`9146ad5`) states:

```
REAL_USE_READINESS:               YES
CONTROLLED_REAL_USE_ALLOWED:      YES
DEFECTS_FOUND:                    0
BLOCKING_DEBT:                    0
```

PO8's own four gating questions are all **PASS**:

1. **Chain coherence** — PO1–PO6 runs end-to-end on a fresh
   instance root without surfacing an integration defect.
2. **Anti-centrality** — zero banned central-service tokens
   (Instagram, Facebook, LinkedIn, Post, Caption, Feed, Social,
   Logo, Naming, Website, Brand-diagnosis,
   monthly-content-planning) appear in `src/product-operations/`
   outside a comment-of-forbiddenness.
3. **Storage authority** — PO1 writes only to `domain/works/`,
   PO4 only to `records/deliverables/`, PO5 (Review) only to
   `records/reviews/`, PO5 (QA) only to `records/qa/`, PO6
   (Feedback) only to `records/operational-feedback/`, PO6
   (Learning) writes nothing.
4. **Failure honesty** — invalid inputs throw closed error
   codes (no silent `{ok: false}` returns, no silently-wrong
   results).

**Verdict:** PO8 closure **CONFIRMED**.

---

## 5. The CRU0 test fix (the only non-doc change in this commit)

PO8's G2 test (`po8RealUseReadiness.test.js` §G) was authored
against a 3-arg call signature for `deriveClientLearning`:

```js
const a = await deriveClientLearning(root, 'po8-client', { now: fixedNow });
const b = await deriveClientLearning(root, 'po8-client', { now: fixedNow });
```

The closed V1 signature is `(instanceRoot, opts)` — 2 args, with
`opts.now` injectable. The historical 3-arg form silently
produced non-deterministic `generatedAt` values because the
string `'po8-client'` was being passed as `opts` (a string, not
an object), so `opts.now` was `undefined` and `resolveNow()`
fell through to `new Date().toISOString()`.

**PO8's G2 test failed on a clean re-run** because of this
signature drift. The fix is two call-site changes:

1. `po8RealUseReadiness.test.js` line 261 (C1): remove the
   `'po8-client'` string from the
   `deriveClientLearning(root, 'po8-client')` call.
2. `po8RealUseReadiness.test.js` lines 393–394 (G2): remove
   the `'po8-client'` string from both
   `deriveClientLearning(root, 'po8-client', opts)` calls.

After the fix, `npm test` is 1548/1548 passing.

**The fix is a TEST-ONLY change.** No production source file is
modified. The behavior under test
(`deriveClientLearning(root, opts)`) is the closed V1 contract
and is unchanged. The test was incorrect; the test is now
correct.

The runbook §2.9 documents the 2-arg signature explicitly so
operator code does not repeat the historical mistake.

This test fix is a **CRU0 allowed exception** under the
directive's "Tests only if needed to verify documentation
references" carve-out. Without it, the §3 baseline does not
pass on a freshly-cloned checkout, and CRU0 cannot close.

---

## 6. Runbook gap (CRU0 §4)

`CREATIO_OS_PRODUCT_OPERATIONS_V1_RUNBOOK.md` did not exist at
`9146ad5`. CRU0 created it.

The runbook is a **concise operator daily-use reference** — *what
to do, in what order, with which function, against which path*.
It is not an architecture document. It covers:

- The closed V1 mental model (one screen).
- The init flow.
- The full chain in 9 steps, with function signatures, return
  shapes, and operator decision points.
- Day-to-day queries.
- The closed error codes (where to find them).
- The closed enums.
- The "no runtime" rule.
- Storage authority.
- Anti-centrality smell test.
- The three things the runbook does NOT cover (real engagement
  selection, Studio methodology, Vertical state machines).
- Where to get help.

**Verdict:** Runbook gap **CLOSED**.

---

## 7. Handoff document (CRU0 §5–§15)

`CREATIO_OS_CONTROLLED_REAL_USE_HANDOFF.md` is the V1
operational handoff. It covers:

- **§1** Closed V1 status (the four PO8 questions, all PASS).
- **§2** What V1 is and is not (recording vs. runtime, JSON vs.
  database, library vs. UI, etc.).
- **§3** The operator flow (10 steps, with READ/WRITE/DERIVED
  classification per step).
- **§4** Public API surface as exported by
  `src/product-operations/` — every function and constant an
  operator may import, plus the internal helpers they must not
  import.
- **§5** Operational friction (10 candid friction points the
  operator will feel on the first engagement — none are V1
  defects).
- **§6** Studio content inventory (4 agents, 3 standards, 4
  skills, 15 templates) with REAL_BUT_INCOMPLETE / PLACEHOLDER /
  ABSENT classification.
- **§7** Real Capability inventory (exactly 4 real Studio
  Capabilities, all `CONTENT_REQUIRED`; 0 `READY`, 0
  `ARCHITECTURE_BLOCKED`).
- **§8** Real Vertical inventory (exactly 1 Vertical,
  `monthly-content-planning`, `experimental` — explicitly **not**
  to be used in the first pilot).
- **§9** Pilot selection criteria (3 candidate pilots
  qualitatively evaluated; first pilot = public brand audit).
- **§10** Creatio-as-client safety (3 guardrails).
- **§11** CRU1 stop conditions (6 explicit stop triggers).
- **§12** Constraints that flow from PO8.
- **§13** Backup / git practice for the first pilot.
- **§14** Real data policy for CRU1.
- **§15** Minimum CRU1 content gaps (operator's pre-flight
  checklist).
- **§16** How CRU0 closes.
- **§17** What the user does next.
- **§18** Document index.

**Verdict:** Handoff document **CREATED** and self-consistent
with the runbook and the PO8 report.

---

## 8. CRU1 stop conditions (CRU0 §16)

The handoff document §11 lists the six CRU1 stop conditions:

1. **V1 contract failure** (architecture STOP — defect).
2. **V1 contract ambiguity** (usability STOP — feedback).
3. **V1 contract mismatch** (content STOP — runbook edit).
4. **Operational budget exhausted** (operator STOP — usability).
5. **Real-client data leak risk** (data STOP — move the root).
6. **What "stop" means** — preserve the instance root, file
   feedback, resume or terminate.

**Verdict:** CRU1 stop conditions **DEFINED** in the handoff
document.

---

## 9. CRU0 closes (CRU0 §17)

CRU0 closes when the following are all true. Each is asserted in
this report:

| # | Check | Status |
|---|-------|--------|
| 1 | `CREATIO_OS_PRODUCT_OPERATIONS_V1_RUNBOOK.md` exists | ✓ (this commit) |
| 2 | `CREATIO_OS_CONTROLLED_REAL_USE_HANDOFF.md` exists | ✓ (this commit) |
| 3 | `CREATIO_OS_CRU0_OPERATIONAL_HANDOFF_REPORT.md` exists | ✓ (this commit) |
| 4 | `npm test` 1548/1548 pass | ✓ (after §5 fix) |
| 5 | `run_w1.py` 34/34 pass | ✓ |
| 6 | `run_all.py` 13/13 pass | ✓ |
| 7 | Zero `__pycache__` / `.pyc` | ✓ |
| 8 | `src/**` diff empty | ✓ |
| 9 | Commit message `docs(controlled-use): establish V1 operational handoff (CRU0)` | ✓ |
| 10 | Parent `9146ad5`, not amended, not pushed | ✓ |

**Verdict:** CRU0 **CLOSED**.

---

## 10. The CRU0 → CRU1 boundary

CRU0 ends with:

```
CRU1_REQUIRES_EXPLICIT_USER_SELECTION: YES
NEXT: SELECT_FIRST_CONTROLLED_ENGAGEMENT
STOP. DO NOT CREATE A REAL CLIENT INSTANCE.
DO NOT START CRU1. DO NOT PUSH.
```

The user (the human in the loop) selects the first CRU1
engagement. The closed V1 surface is ready; the operator flow is
documented; the public API is inventoried; the Studio content
and Capabilities and Vertical are inventoried with honest
classifications; the pilot criteria are defined; the safety
guardrails are stated; the stop conditions are explicit.

**The user may also decline to start CRU1.** That is a valid
outcome. CRU0's job is the handoff, not the pilot.

---

## 11. What CRU0 did **not** do (negative space)

CRU0 did **not**:

- add a real client instance to the repo;
- push a real client instance to a remote;
- import real client data of any kind;
- create a new Vertical (the only Vertical in the tree is
  `monthly-content-planning`, experimental, pre-existing);
- create a new Capability (the 4 Studio Capabilities are the
  only real Capabilities, pre-existing);
- create a new storage root (the W3 surface is the last such
  wave);
- modify any production source file (the `src/**` diff is
  empty);
- modify any V1 contract document (PO0–PO8 reports,
  `CREATIO_OS_PRODUCT_OPERATIONS_V1.md`,
  `CREATIO_OS_FOUNDATION_V1.md` are all byte-equal to
  `9146ad5`);
- start CRU1;
- amend the parent `9146ad5`.

CRU0's only deliverables are documentation and the §5 test fix.
The documentation is honest about V1's closed status; the test
fix is honest about the test's pre-existing signature drift.

---

## 12. Files in this commit

```
CREATIO_OS_PRODUCT_OPERATIONS_V1_RUNBOOK.md                  (new)
CREATIO_OS_CONTROLLED_REAL_USE_HANDOFF.md                    (new)
CREATIO_OS_CRU0_OPERATIONAL_HANDOFF_REPORT.md                (new, this file)
tests/product-operations/po8RealUseReadiness.test.js         (2-line test fix in §G2 and §C1)
```

No other paths are staged. The commit parent is `9146ad5`.

The pre-existing untracked W10–W17 reports in the working tree
(`CREATIO_OS_W10_REPORT.md`, …, `CREATIO_OS_W17_*_REPORT.md`,
`settings.local.json`, `.DS_Store`) are not part of this commit.
They are pre-CR documentation drift and are explicitly out of
scope for CRU0.

---

## 13. Appendices

### 13.1 Diff against parent (PO8 = `9146ad5`)

```
$ git diff --stat 9146ad5 HEAD -- src/
(empty)
```

### 13.2 Test fix diff

```
$ git diff 9146ad5 HEAD -- tests/product-operations/po8RealUseReadiness.test.js
--- a/tests/product-operations/po8RealUseReadiness.test.js
+++ b/tests/product-operations/po8RealUseReadiness.test.js
@@ -258,1 +258,1 @@
- const clientL = await deriveClientLearning(root, 'po8-client');
+ const clientL = await deriveClientLearning(root);
@@ -393,2 +393,2 @@
- const a = await deriveClientLearning(root, 'po8-client', { now: fixedNow });
- const b = await deriveClientLearning(root, 'po8-client', { now: fixedNow });
+ const a = await deriveClientLearning(root, { now: fixedNow });
+ const b = await deriveClientLearning(root, { now: fixedNow });
```

The diff is exactly 3 line changes in 2 distinct call sites. No
surrounding code is affected. The `deriveClientLearning` function
itself is unchanged.

### 13.3 Why a 2-arg signature is the right one

The closed V1 contract for `deriveClientLearning` is in
`src/product-operations/learningModel.js`:

```js
export async function deriveClientLearning(instanceRoot, opts) { … }
```

`opts` is `{ now? }` — an options object. The function reads all
records under the instance root (the client *is* the instance
root in V1) and aggregates signals. There is no client-id
parameter because the V1 model does not have a multi-client
abstraction: each `<root>` is a single client instance. The
historical 3-arg form was a confusion of "clientId" (a string)
with "client" (the instance root). The 2-arg form is correct.

The runbook §2.9 documents this explicitly so operator code
does not repeat the historical mistake.

### 13.4 What CRU0 is NOT

CRU0 is **not**:

- PO9 (no new architectural phase).
- Phase 3 (no successor to the V1 closed surface).
- Engagement OS V1 (no multi-actor model, no networking, no
  collaboration layer).
- A redesign of Foundation (Foundation V1 is unmodified).
- A redesign of PO0–PO8 (all source is unmodified).
- A real engagement (no client is selected, no client instance
  is created, no client data is imported).

CRU0 is: a **documentation wave** that hands off the closed V1
surface to a real-world operator (the user) who will decide
whether and how to start a controlled real engagement. CRU0
itself does not start the engagement.

---

## 14. CRU0 closed

The closed V1 surface is ready for controlled real use. The
handoff is documented. The pilot criteria are defined. The stop
conditions are explicit. The user holds the next move.

```
CRU0_STATUS:                       CLOSED
V1_REAL_USE_READINESS:             YES
V1_CONTROLLED_REAL_USE_ALLOWED:    YES
NEXT:                              SELECT_FIRST_CONTROLLED_ENGAGEMENT
CRU1_REQUIRES_EXPLICIT_USER_SELECTION: YES
STOP. DO NOT CREATE A REAL CLIENT INSTANCE. DO NOT START CRU1. DO NOT PUSH.
```
