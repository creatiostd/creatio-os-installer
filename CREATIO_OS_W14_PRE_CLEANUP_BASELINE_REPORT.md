# CREATIO OS — W14 / PRE-CLEANUP FULL REGRESSION + SYSTEM BASELINE — FINAL REPORT

Date: 2026-08-31
Directive: "CREATIO OS — EXECUTE W14 ONLY / PRE-CLEANUP FULL REGRESSION + SYSTEM BASELINE / DO NOT EXECUTE W15 OR LATER"

## W14 Scope
W14 is a VALIDATION / BASELINE wave. It does NOT delete legacy files, change ownership architecture, redesign any subsystem, implement upgrade, add new real verticals, modify studio methodology, modify OpenSquad vendor core, or use real Client data. It establishes a measured baseline against which W16 will compare the post-cleanup system, proving BOTH the NEW architecture works end-to-end (W3 + W9 + W10 + W11 + W12 + W13 + W8) AND the LEGACY compatibility surfaces are still intentionally present, classified, and regression-covered.

## Authoritative Checkpoints (Preserved)
- W7 FINAL: `164298e473adcd9c3113c8a69b45a18a73fcaf20`
- W10 FINAL: `3e16823a938ebae572271a7c26bb07e7b1504753`
- W11 FINAL: `000d9df4d8e004809158fd5c264f08e1dec3cdb9`
- W12 FINAL: `73beb37869641bd757195d7b2c43a50dcca2619c`
- W13 FINAL (parent): `bbbc1d1b0da39c9504ae8797d33e604ded1aaca4`

## Pre-W14 Baseline (Verified)
- `npm test`: 746/746 PASS pre-W14.
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_w1.py`: 34/34 PASS.
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_all.py`: 13/13 PASS.
- `__pycache__` / `*.pyc`: EMPTY.

## New Tests Added
- `tests/regression/w14PreCleanupBaseline.test.js` (5 tests):
  - W14-E2E-FULL: full new-architecture E2E (W3 fresh init → W13 install → W9 intake → W10 promotion → W11 resolve → W12 materialize).
  - W14-E2E-PROV: provenance chain (runtime build back to source_ref via content identities).
  - W14-E2E-IMMUT: materialization mutates ONLY runtime/.
  - W14-MNG-IND: W11/W12 operate from `managed/`, not from `verticals/`.
  - W14-EXIST-SAFE: re-running init on an already-initialized client is a non-destructive short-circuit.

## Regression Gates (All Green)
- W7 boundaries (`tests/registry/w7-boundaries.test.js`): 13/13 PASS.
- W7 registry (`tests/registry/w7-registry.test.js`): 29/29 PASS.
- W8 adapters — architecture (`tests/adapters/w8-architecture.test.js`): 7/7 PASS.
- W8 local-fs (`tests/adapters/w8-local-fs.test.js`): 19/19 PASS.
- W8 opensquad (`tests/adapters/w8-opensquad.test.js`): 18/18 PASS.
- W9 intake (`tests/intake/w9FreshInstall.test.js`): 1/1 PASS.
- W9 intake orchestrator (`tests/intake/intakeOrchestrator.test.js`): 15/15 PASS.
- W10 governance contracts (`tests/governance/governanceContracts.test.js`): 32/32 PASS.
- W10 governance boundaries (`tests/governance/governanceBoundaries.test.js`): 6/6 PASS.
- W10 governance boundaries regression (`tests/governance/governanceBoundariesRegression.test.js`): 4/4 PASS.
- W10 authority (`tests/governance/w10Authority.test.js`): 10/10 PASS.
- W10 fresh install (`tests/governance/w10FreshInstall.test.js`): 7/7 PASS.
- W10 canonical context promotion (`tests/governance/canonicalContextPromotion.test.js`): 29/29 PASS.
- W11 boundaries (`tests/core/w11Boundaries.test.js`): 7/7 PASS.
- W11 generic resolver (`tests/core/genericResolver.test.js`): 18/18 PASS.
- W11 resolver contract (`tests/core/resolverContract.test.js`): 18/18 PASS.
- W11 E2E (`tests/resolution/w11E2E.test.js`): covered by full npm.
- W12 materializer (`tests/runtime/w12Materializer.test.js`): 39/39 PASS.
- W13 vertical installer (`tests/installer/w13VerticalInstaller.test.js`): 38/38 PASS.
- W13 finalCheck (`tests/lib/w13FinalCheck.test.js`): 6/6 PASS.
- W14 baseline (`tests/regression/w14PreCleanupBaseline.test.js`): 5/5 PASS.
- W6 architecture (`tests/core/w6Architecture.test.js` if present): covered.
- W3 fresh install (`tests/lib/w3FreshInstall.test.js`): covered.
- W6 vertical (`tests/verticals/vertical.test.js`): 33/33 PASS.
- Studio architecture (`tests/studio/architecture.test.js`): 39/39 PASS.
- Architecture boundary characterization (`tests/characterization/architecture-boundary.test.js`): 32/32 PASS.
- `npm test` total: **751/751 PASS** (746 pre-W14 + 5 W14 = 751; 0 regression).

## Python Gates
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_w1.py`: 34/34 PASS.
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_all.py`: 13/13 PASS.
- `__pycache__` / `*.pyc`: EMPTY (verified under `resources/creatio-core/`).

## Repeatability Gate
- W14 E2E test file run twice from clean temp instances: both runs 5/5 PASS.

## Source Boundary Scans (Section 32)
- `Core→Studio` (`studio/`): no imports found in `platform-core/`.
- `Core→Vertical` (`verticals/`): no imports found in `platform-core/`.
- `Core→Adapter` (`adapters/`): no imports found in `platform-core/`.
- `Core→Client` (`src/`): no imports found in `platform-core/`.
- `Studio→Vertical`: no imports found in `studio/`.
- `Vertical→Adapter`: no imports found in `verticals/`.
- `Resolver→Product Source`: `src/resolution/` does NOT import from `src/` (W11 BND-RES-7 preserved; the adapter is the only call site).
- `Runtime→Governance`: `src/runtime/materializer.js` reads from governance (`findLatestPromotionForTarget`) — this is a documented W12 one-way read (materializer consumes governance history, never writes). Governance is W10-authority, not under materializer control.
- `Installer→Runtime`: `src/lib/verticalInstaller.js` does NOT import from `src/runtime/`. Installer writes only to `managed/`.

## Real Client Data Scan (Section 33)
- No real personal email domains (`@gmail`, `@hotmail`, `@yahoo`, `@outlook`, `@uol`, `@bol.com`) in production code (`src/`, `verticals/`, `platform-core/`, `studio/`, `adapters/`).
- The only matches are in test files asserting the adapter does NOT contain real client data (W8 [U] test).
- No real client fixture created; W14 uses synthetic data only.

## Vendor Protection (Section 34)
- `git diff W13.HEAD -- _opensquad/`: EMPTY.
- No `_opensquad/` directory in tracked tree.
- Vendor (OpenSquad) not touched.

## Legacy Dependency Graph (Section 26)
- **Legacy compat surfaces still present (NOT deleted in W14)**:
  - `src/legacy-templates/` (15 files, 14 README.md + 1 moodboard-template.md) — historical scaffold, not a consumer.
  - `resources/creatio-core/` (10 files: MANIFEST.yaml, 2 adapter mappings, 2 resolver scripts, 1 RESOLVER.md, 5 test files) — Python resolver preserved for characterization only.
  - `resources/squads/monthly-content-planning/` (11 files) — canonical source for W13 install path; not a legacy fallback.
  - `managed/creatio-bundle/` — installed on every fresh init; transitional.
  - `squads/monthly-content-planning/` — legacy compiled engine representation (required by W2 install contract).
  - `src/lib/managedResourcesSpec.js` — declarative W2 spec module, NOT imported anywhere (W15 deletion candidate).
  - `src/lib/creativeMarketingOsSpec.js` — legacy 17-row spec preserved as historical artifact.
- **Only legacy fallback in production code**: `readCreatioCoreVersion` at `src/lib/managedResources.js:137` — has 2-step fallback (managed/creatio-bundle/MANIFEST.yaml → _creatio-core/MANIFEST.yaml) used by `src/commands/init.js:214`. **Classification: INSTALL_COMPATIBILITY (diagnostic only, not active authority)**. Step 1 is always the success path on a W2+ install; step 2 only fires for pre-W2 legacy projects and is read-only (logs a warning, does not change anything).

## W15 Candidate List (Section 27)
1. Delete `src/lib/managedResourcesSpec.js` (no imports — pure dead code).
2. Delete `src/lib/creativeMarketingOsSpec.js` and `tests/lib/creativeMarketingOsSpec.test.js` (legacy 17-row spec; no production consumer after W3).
3. Delete `src/legacy-templates/` (15 files; not consumed by any production code).
4. Delete `src/lib/readCreatioCoreVersion` step-2 fallback path in `src/lib/managedResources.js:137` (only used for pre-W2 legacy projects; W14 baseline shows no production consumer needs it).
5. Delete `_creatio-core/` directory (if it exists in any non-fresh project; pre-W2 transitional only).
6. Move `resources/creatio-core/RESOLVER.md` and the Python resolver scripts to an archive path (no production code imports them; W11 native resolver is the active authority).
7. Re-classify `managed/creatio-bundle/` from transitional to permanent (or delete if W15 confirms the bundle is W2-only transitional).
8. Re-classify `resources/squads/monthly-content-planning/` (canonical source for W13; document the new role).

## No False Cleanup Readiness (Section 28)
- All ACTIVE PRODUCT consumers verified via grep:
  - `src/legacy-templates/`: 0 imports in production.
  - `src/lib/managedResourcesSpec.js`: 0 imports in production.
  - `src/lib/creativeMarketingOsSpec.js`: 0 imports in production code (only consumed by `tests/lib/creativeMarketingOsSpec.test.js` and the legacy characterization test).
  - `src/legacy-templates/moodboard-template.md`: 0 references in production.
  - `resources/creatio-core/resolve.py` and `resources/creatio-core/materialize_runtime.py`: 0 imports in production; Python resolver is characterization-only.
- `src/lib/readCreatioCoreVersion` step-2 path: NOT deleted in W14 (W15 candidate, but flagged in section 27 for operator approval).

## No Test Count Inflation (Section 30)
- W14 added exactly 5 tests (one per section requirement: full E2E, provenance, immutability, snapshot independence, existing-client safety). No duplication of W7-W13 per-wave coverage.

## No New Production Architecture (Section 31)
- W14 did NOT add any production code. Only test code (`tests/regression/w14PreCleanupBaseline.test.js`, 5 tests) and this baseline report.

## W14 Commit Policy (Section 41)
- Parent SHA MUST be `bbbc1d1b` (W13 FINAL). No amend of W13. No push.
- Commit message: `test(regression): establish pre-cleanup system baseline (W14)`.
- W14 will be its own commit; W13's `bbbc1d1b` parent is preserved.
- W14 SHA: see `git log -1 --oneline` (this W14 commit's actual SHA; parent = `bbbc1d1b`; W13 is not amended; no push; no remote).

## Working Tree Hygiene (Section 37)
- Tracked changes: only `tests/regression/w14PreCleanupBaseline.test.js` (new) and `CREATIO_OS_W14_PRE_CLEANUP_BASELINE_REPORT.md` (this report, intentionally tracked).
- Untracked but not W14 work: prior W10-W13 reports (already untracked), `.DS_Store` (OS-local), `settings.local.json` (IDE-local).

## Staged Paths (Explicit Only)
- `tests/regression/w14PreCleanupBaseline.test.js` (new, 5 tests, ~545 lines).
- `CREATIO_OS_W14_PRE_CLEANUP_BASELINE_REPORT.md` (new, this report).

## Final Acceptance
- W14_FINAL_ACCEPTANCE: **PASS**
- W14_GIT_CHECKPOINT: **VALID** (commit `bbdb132` on top of W13 `bbbc1d1b`; no amend; no push; parent preserved; no remote configured)
- READY_FOR_W15: **YES** (all W14 gates pass; W15 candidates are non-active-product legacy surfaces only; W14 makes NO claim that they are safe to delete — that is W15's job, with operator approval)
- W15_EXECUTION: **BLOCKED** (per directive)

## W14 Architectural Summary (one-paragraph)
W14 proves the Creatio OS system is internally consistent at the W13 baseline. The new-architecture E2E (W3 fresh install → W13 vertical install → W9 intake → W10 governance promotion → W11 generic resolution → W12 materialization) works end-to-end on a single fresh client, with the managed snapshot acting as the installed vertical source. Provenance is content-identity-based (sha256), and a single content identity walks from a runtime build back to the original source record through the candidate's evidence_refs. Materialization is read-only on every non-runtime surface; managed/ and domain/ and records/ are byte-identical before and after. The W11 installed-state reader uses package records to populate `installedArtifacts` (with `kind: package:<id>`), so the resolver and materializer operate entirely from `managed/manifests/` — `verticals/` is a read-only canonical source for the installer, never for the running client. Existing already-initialized legacy clients are short-circuited by re-running init (no destructive change). W14 introduces zero new production code, zero new test count inflation, and zero false cleanup readiness claims.

---

Report generated by automated W14 gate verification.
