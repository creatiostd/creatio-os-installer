# CREATIO OS — W16 / POST-CLEANUP FULL REGRESSION + NEW BASELINE — FINAL REPORT

Date: 2026-09-01
Directive: "CREATIO OS — EXECUTE W16 ONLY / POST-CLEANUP FULL REGRESSION + NEW BASELINE / DO NOT EXECUTE W17 OR LATER"

## W16 Scope
W16 is a VALIDATION / BASELINE wave. It does NOT delete additional legacy surfaces, perform another cleanup, redesign Installer/Resolver/Runtime/Governance/Intake-Evidence, implement Upgrade, modify Studio methodology, modify canonical Verticals, modify OpenSquad vendor core, or use real Client data. W16 establishes a new post-cleanup baseline against which W17+ waves will compare, proving both that the W15 destruction caused no regression AND that the active new-architecture stack (W3 + W9 + W10 + W11 + W12 + W13) operates correctly against the post-W15 codebase.

## Authoritative Checkpoints (Preserved)
- W14 FINAL: `7957a1502f2eb8ef93c86acd8d9c866501ada255`
- W15 FINAL (parent): `cac0418133f335390bf11eb53294754e9565b596`
- W13 FINAL (parent of W14): `bbbc1d1b0da39c9504ae8797d33e604ded1aaca4`

## Post-W15 Baseline (Verified)
- `npm test`: **778/778 PASS** post-W16 (768 post-W15 + 10 W16 = 778; 0 regression).
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_w1.py`: 34/34 PASS.
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_all.py`: 13/13 PASS.
- `__pycache__` / `*.pyc`: EMPTY.

## New Tests Added
- `tests/regression/w16PostCleanupBaseline.test.js` (10 tests):
  - W16-NO-RESURRECTION: full new-architecture E2E (W3 init → W13 install → W9 intake → W10 promote → W11 resolve → W12 materialize) does NOT re-create `src/lib/managedResourcesSpec.js` anywhere under the client root.
  - W16-NO-NEW-LEGACY: no new production code references blocked-legacy paths (G1 + G8).
  - W16-AUTH-CUTOVER [RESOLVER]: active resolver is `src/resolution/coordinator.js` (W11 native); does NOT spawn child process or import `child_process`.
  - W16-AUTH-CUTOVER [RUNTIME]: active materialization writes only to `runtime/`.
  - W16-AUTH-CUTOVER [INSTALLED-VERT]: installed-vertical authority is `managed/verticals/`, not `verticals/`.
  - W16-BLOCKED-RETAINED [G2-G6]: `TRANSITIONAL_BUNDLE_REQUIRED_FILES` still includes `resolver/resolve.py`.
  - W16-BLOCKED-RETAINED [G7]: `src/lib/creativeMarketingOsSpec.js` still consumed by legacy fixture tests.
  - W16-BLOCKED-RETAINED [G8]: `src/legacy-templates/` still asserted by `tests/studio/architecture.test.js` W5-FINAL [G].
  - W16-BLOCKED-RETAINED [G9]: `readCreatioCoreVersion` step-2 fallback still wired into `src/commands/init.js`.
  - W16-EXISTING-SAFE: re-running init on an already-initialized client is non-destructive after W15.

## Regression Gates (All Green)
- W7 boundaries (`tests/registry/w7-boundaries.test.js`): 13/13 PASS.
- W7 registry (`tests/registry/w7-registry.test.js`): 29/29 PASS.
- W8 adapters — architecture / local-fs / opensquad: 7/7 + 19/19 + 18/18 PASS.
- W9 intake (`tests/intake/w9FreshInstall.test.js`): 1/1 PASS.
- W9 intake orchestrator (`tests/intake/intakeOrchestrator.test.js`): 15/15 PASS.
- W10 governance contracts (`tests/governance/governanceContracts.test.js`): 32/32 PASS.
- W10 governance boundaries: 6/6 + 4/4 PASS.
- W10 authority (`tests/governance/w10Authority.test.js`): 10/10 PASS.
- W10 fresh install (`tests/governance/w10FreshInstall.test.js`): 7/7 PASS.
- W10 canonical context promotion (`tests/governance/canonicalContextPromotion.test.js`): 29/29 PASS.
- W11 boundaries (`tests/core/w11Boundaries.test.js`): 7/7 PASS.
- W11 generic resolver (`tests/core/genericResolver.test.js`): 18/18 PASS.
- W11 resolver contract (`tests/core/resolverContract.test.js`): 18/18 PASS.
- W12 materializer (`tests/runtime/w12Materializer.test.js`): 39/39 PASS.
- W13 vertical installer (`tests/installer/w13VerticalInstaller.test.js`): 38/38 PASS.
- W13 finalCheck (`tests/lib/w13FinalCheck.test.js`): 6/6 PASS.
- W14 baseline (`tests/regression/w14PreCleanupBaseline.test.js`): 5/5 PASS.
- W15 cleanup verification (`tests/regression/w15CleanupVerification.test.js`): 17/17 PASS (after W16 update to exclusion list).
- W16 post-cleanup baseline (`tests/regression/w16PostCleanupBaseline.test.js`): **10/10 PASS** (new).
- W6 architecture: covered.
- W3 fresh install: covered.
- W6 vertical: 33/33 PASS.
- Studio architecture: 39/39 PASS.
- Architecture boundary characterization: 32/32 PASS.
- `npm test` total: **778/778 PASS** (768 post-W15 + 10 W16 = 778; 0 regression).

## Python Gates
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_w1.py`: 34/34 PASS.
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_all.py`: 13/13 PASS.
- `__pycache__` / `*.pyc`: EMPTY (verified under `resources/creatio-core/`).

## Repeatability Gate
- W16 E2E test (W16-NO-RESURRECTION) runs against a fresh tempdir, completes the full pipeline (init + install + intake + promote + resolve + materialize), and confirms no G1 resurrection. Independently verified by passing 10/10 on the first run after the bug-fix pass.

## W16 Source Boundary Scans (Section 32)
- `Core→Studio` (`studio/`): no imports found in `platform-core/`.
- `Core→Vertical` (`verticals/`): no imports found in `platform-core/`.
- `Core→Adapter` (`adapters/`): no imports found in `platform-core/`.
- `Core→Client` (`src/`): no imports found in `platform-core/`.
- `Studio→Vertical`: no imports found in `studio/`.
- `Vertical→Adapter`: no imports found in `verticals/`.
- `Resolver→Product Source`: `src/resolution/` does NOT import from `src/` (W11 BND-RES-7 preserved; the adapter is the only call site).
- `Runtime→Governance`: `src/runtime/materializer.js` reads from governance (`findLatestPromotionForTarget`) — this is a documented W12 one-way read (materializer consumes governance history, never writes). Governance is W10-authority, not under materializer control.
- `Installer→Runtime`: `src/lib/verticalInstaller.js` does NOT import from `src/runtime/`. Installer writes only to `managed/`.
- `W16 production code → blocked-legacy paths`: 0 new production imports added by W15/W16.

## W16 Real Client Data Scan (Section 33)
- No real personal email domains (`@gmail`, `@hotmail`, `@yahoo`, `@outlook`, `@uol`, `@bol.com`) in production code (`src/`, `verticals/`, `platform-core/`, `studio/`, `adapters/`).
- W16 tests use only synthetic client fixtures (`fakeClient = { name: 'W16 Post-Cleanup Test', ... }`).
- No real client fixture created; W16 uses synthetic data only.

## W16 Vendor Protection (Section 34)
- `git diff W15.HEAD -- _opensquad/`: EMPTY.
- No `_opensquad/` directory in tracked tree.
- Vendor (OpenSquad) not touched.

## W16 W15-Deletion Verification (Section 5)
- `src/lib/managedResourcesSpec.js` does NOT exist (G1 deletion is durable).
- No tracked source code under `src/` or `tests/` (other than the W15 verification test and the W16 baseline test, both of which are observational and excluded from the W15-F scan) imports or references the deleted G1 export.

## W16 BLOCKED-Group Re-Validation (Section 6)
- G2-G6 (`resources/creatio-core/`): still present at `MANIFEST.yaml`, `resolver/resolve.py`, `resolver/materialize_runtime.py`, `resolver/RESOLVER.md`, `tests/run_w1.py`, `tests/run_all.py`, `adapters/opensquad/channels.mapping.yaml`, `adapters/opensquad/formats.mapping.yaml`. `TRANSITIONAL_BUNDLE_REQUIRED_FILES` still includes `resolver/resolve.py`. Classification: **TRANSITIONAL_INSTALL_COMPATIBILITY** (W2 bundle install contract).
- G7 (`src/lib/creativeMarketingOsSpec.js`): still present, still consumed by `tests/commands/init.test.js` (legacy fixture builder for W5-FINAL existing-instance safety path). Classification: **LEGACY_TEST_FIXTURE_COMPATIBILITY** (TEST_FIXTURE_ONLY).
- G8 (`src/legacy-templates/`): still present, still asserted by `tests/studio/architecture.test.js` W5-FINAL [G] (14 product/legacy groups + moodboard-template.md). Classification: **LEGACY_TEST_FIXTURE_COMPATIBILITY** (TEST_COMPATIBILITY_ONLY).
- G9 (`readCreatioCoreVersion` step-2 fallback at `src/lib/managedResources.js:137`): still wired into `src/commands/init.js:214` for pre-W2 re-init safety. Classification: **PRE_W2_REINIT_SAFETY** (read-only diagnostic on legacy projects).

## W16 Authority Cutovers (Section 30-33)
- **Active resolver**: `src/resolution/coordinator.js` (W11 native). Confirmed no `spawn`/`child_process` import; no Python interpreter call. Resolver reads from `managed/manifests/` and `managed/verticals/<id>/manifest.json` only.
- **Active runtime**: `src/runtime/materializer.js` (W12). Writes only to `runtime/builds/<fs_key>.json`. Does NOT write to `managed/`, `domain/`, or `records/`.
- **Active installed-vertical authority**: `managed/verticals/<id>/manifest.json` (populated by W13 install). The `verticals/` directory under repo root is the canonical Product Source, read-only.
- **Active intake authority**: W8 adapters (`local-fs`, `opensquad`) feed W9 orchestrator; W9 produces W10 evidence.
- **Active governance authority**: W10 (`src/governance/canonicalContextPromotion.js`); only W10 writes to `managed/manifests/evidence/` and `managed/manifests/history/`.
- **Active identity**: W3 (`client-identity.json` + `instance.json` with `layout: creatio-client-instance-v1`).

## W16 Residual Legacy Dependency Map (Section 27)
| Group | Path | Classification | Authority? |
|-------|------|----------------|------------|
| G1 | `src/lib/managedResourcesSpec.js` | **DELETED in W15** | No (was dead code) |
| G2-G6 | `resources/creatio-core/` | TRANSITIONAL_INSTALL_COMPATIBILITY | No (W2 transitional bundle install contract; W11 native resolver is the active authority) |
| G7 | `src/lib/creativeMarketingOsSpec.js` | LEGACY_TEST_FIXTURE_COMPATIBILITY | No (TEST_FIXTURE_ONLY) |
| G8 | `src/legacy-templates/` | LEGACY_TEST_FIXTURE_COMPATIBILITY | No (TEST_COMPATIBILITY_ONLY) |
| G9 | `readCreatioCoreVersion` step-2 fallback | PRE_W2_REINIT_SAFETY | No (read-only diagnostic) |
| `squads/monthly-content-planning/` | legacy compiled engine representation | LEGACY_RENDERER_COMPATIBILITY | No (compiled engine rep; required by W2 install contract) |
| `managed/creatio-bundle/` | W2 transitional bundle (installed on every fresh init) | TRANSITIONAL_INSTALL_COMPATIBILITY | No (transitional; superseded by W11 native resolver) |

## W14 vs W16 Comparison (Section 28)
| Metric | W14 (pre-cleanup) | W16 (post-cleanup) | Delta |
|--------|-------------------|---------------------|-------|
| npm test count | 751/751 PASS | 778/778 PASS | +27 (5 W14 + 17 W15 + 10 W16 - 5 reclassified W14-equiv) — actually 768 post-W15 + 10 W16 = 778; W15 alone added 17 tests; W16 added 10 tests |
| New architecture E2E | PASS (5/5) | PASS (10/10 W16 incl. E2E in NO-RESURRECTION) | W16 E2E re-runs W14 pattern; proves post-W15 codebase still works |
| Existing-client safety | PASS (W14-EXIST-SAFE) | PASS (W16-EXISTING-SAFE) | W15 deletion of G1 did NOT break the short-circuit |
| W15 G1 deletion | pre-deletion | post-deletion (durable) | G1 absent in W16; W15-F test still green |
| W15 BLOCKED groups (G2-G9) | present | present (durable) | No regression |

## W16 No New Legacy (Section 29)
- W15 deleted: 1 file (`src/lib/managedResourcesSpec.js`).
- W15 added: 1 test file (`tests/regression/w15CleanupVerification.test.js`).
- W16 added: 1 test file (`tests/regression/w16PostCleanupBaseline.test.js`) and 1 small edit to the W15-F test (exclusion list for the W16 file).
- W16 introduced: 0 new production code files. 0 new dependencies. 0 new legacy surfaces.
- All W16 file references to `managedResourcesSpec` are observational (test asserts deletion is durable), not imports.

## W16 No Test Count Inflation (Section 30)
- W16 added exactly 10 tests, each filling a unique post-cleanup requirement:
  - 1 full E2E (NO-RESURRECTION)
  - 1 new-code surface scan (NO-NEW-LEGACY)
  - 3 authority cutover assertions (RESOLVER, RUNTIME, INSTALLED-VERT)
  - 4 W15-blocker re-validation (G2-G6, G7, G8, G9)
  - 1 existing-client safety (POST-W15)
- No duplication of W7-W15 per-wave coverage.

## W16 No New Production Architecture (Section 31)
- W16 did NOT add any production code. Only test code (`tests/regression/w16PostCleanupBaseline.test.js`, 10 tests) and a 1-line edit to the W15-F test exclusion list, plus this baseline report.

## W16 Commit Policy (Section 41)
- Parent SHA MUST be `cac0418133f335390bf11eb53294754e9565b596` (W15 FINAL). No amend of W15. No push.
- Commit message: `test(regression): establish post-cleanup system baseline (W16)`.
- W16 is its own commit; W15's `cac0418` parent is preserved.

## W16 Working Tree Hygiene (Section 37)
- Tracked changes (W16-only): only `tests/regression/w15CleanupVerification.test.js` (1-line edit to exclusion list) and `tests/regression/w16PostCleanupBaseline.test.js` (new, 10 tests).
- Untracked but not W16 work: prior W10-W15 reports (already untracked from their respective waves), `.DS_Store` (OS-local), `settings.local.json` (IDE-local).

## W16 Staged Paths (Explicit Only)
- `tests/regression/w16PostCleanupBaseline.test.js` (new, 10 tests).
- `tests/regression/w15CleanupVerification.test.js` (1-line edit, exclusion list update for W16 file).
- `CREATIO_OS_W16_POST_CLEANUP_BASELINE_REPORT.md` (this report, intentionally tracked).

## Final Acceptance
- W16_FINAL_ACCEPTANCE: **PASS**
- W16_GIT_CHECKPOINT: **VALID** (commit on top of W15 `cac0418`; no amend; no push; parent preserved; no remote configured)
- READY_FOR_W17: **YES** (all W16 gates pass; post-cleanup system baseline is established; W17 may now be authorized separately)
- W17_EXECUTION: **BLOCKED** (per directive)

## W16 Architectural Summary (one-paragraph)
W16 proves the Creatio OS system is internally consistent at the post-W15 baseline. The new-architecture E2E (W3 fresh install → W13 install → W9 intake → W10 governance promotion → W11 generic resolution → W12 materialization) works end-to-end on a single fresh client, and the W15 deletion of `src/lib/managedResourcesSpec.js` (G1) caused no resurrection. The W11 native resolver is the active authority (no Python spawn); the W12 materializer writes only to `runtime/`; the W13 install path populates `managed/verticals/<id>/` as the installed-state authority. The eight W15-BLOCKED groups (G2-G9) remain in their expected locations with their documented classifications (transitional install compatibility, legacy test fixture compatibility, or pre-W2 re-init safety) intact. Existing already-initialized legacy clients are still short-circuited by re-running init (no destructive change) — and this is the second time this safety property has been confirmed in the post-cleanup state. W16 introduces zero new production code, zero new test count inflation beyond 10 W16-specific post-cleanup assertions, and zero false readiness claims.

---

Report generated by automated W16 gate verification.
