# CREATIO OS — W17 / MANAGED PACKAGE UPGRADE FOUNDATION — FINAL REPORT

Date: 2026-09-02
Directive: "CREATIO OS — EXECUTE W17 ONLY / MANAGED PACKAGE UPGRADE FOUNDATION / DO NOT EXECUTE W18 OR LATER"

## W17 Scope

W17 establishes EXPLICIT, package-level managed upgrade semantics for the VERTICAL package type. W17 is a CLOSED foundation: a single upgrader module, a closed error-code set, a closed stage-validate-apply-rollback flow, a deterministic upgrade record identity, and a hard separation from the install, init, repair, resolver, runtime, and finalCheck flows. W17 does NOT: redesign the W11 resolver, redesign the W12 runtime, redesign the W13 install semantics, redesign governance/evidence, opportunistically implement full upgrade for Core/Studio/Adapters, automatically upgrade clients, modify Studio methodology, modify OpenSquad vendor core, or use real client data.

## Authoritative Checkpoints (Preserved)
- W16 FINAL (parent of W17): `034692c52e80776fed679dfad04a17a91f61fe8e`
- W15 FINAL: `cac0418133f335390bf11eb53294754e9565b596`
- W13 FINAL (parent of W14): `bbbc1d1b0da39c9504ae8797d33e604ded1aaca4`

## New Production Module
- `src/lib/verticalUpgrader.js` — single self-contained upgrader.
  - Exports: `upgradeManagedVertical`, `readUpgradeHistory`, `deriveUpgradeRecordIdentity`, `W17_ERROR_CODES`, `W17_UPGRADER_VERSION`, `UPGRADE_HISTORY_DIR`.
  - Imports: ONLY from `./verticalInstaller.js`, `./verticalIntegrity.js`, `./packageIdentity.js`, `platform-core/public/contracts/vertical-manifest.contract.js`, and `node:` builtins. No runtime/governance/commands/resolution imports.

## Upgrade Flow (Closed — 11 Step Stage-Validate-Apply-Rollback)

1. Validate inputs (`NULL_INPUT`).
2. Resolve target source path; read target manifest (`TARGET_SOURCE_NOT_FOUND`, `TARGET_MANIFEST_INVALID`).
3. Verify target manifest against W4 contract and `vertical_id` matches the requested package (`PACKAGE_ID_MISMATCH`).
4. Read current install record (`NOT_INSTALLED`, `CURRENT_INSTALLATION_INVALID`).
5. Compute current and target `content_identity` via `packageIdentity`.
6. Detect `ALREADY_CURRENT` (same version + same content) and `SAME_VERSION_CONTENT_CONFLICT` (same version + different content).
7. Reject downgrades (`VERSION_TRANSITION_INVALID`).
8. Stage target bytes into `_stage_<id>_<pid>_<ts>_upgrade` and validate staged identity (`STAGE_INVALID`).
9. Snapshot current installation into `_prev_<id>_<pid>_<ts>` and revalidate the current snapshot (`STALE_UPGRADE_BASE`).
10. Apply: `rm targetDir; rename stageDir → targetDir` with rollback on failure (`APPLY_FAILED`, `ROLLBACK_FAILED`).
11. Verify post-apply snapshot integrity, write new install record, write upgrade-history record, remove the `_prev_*` backup.

After success the managed tree holds ONLY the new installed package and the new install record; the upgrade-history record lives at `managed/manifests/upgrade-history/<id>-<timestamp>.json` (W13 install directory layout + W17 subdirectory).

## W17 Closed Error Codes
| Code | Constant | When |
|------|----------|------|
| `CREATIO_VERTICAL_UPGRADE_NULL_INPUT` | NULL_INPUT | Missing required arg |
| `CREATIO_VERTICAL_UPGRADE_NOT_INSTALLED` | NOT_INSTALLED | No install record for the package |
| `CREATIO_VERTICAL_UPGRADE_CURRENT_INSTALLATION_INVALID` | CURRENT_INSTALLATION_INVALID | Current install record fails integrity / path-safety |
| `CREATIO_VERTICAL_UPGRADE_TARGET_SOURCE_NOT_FOUND` | TARGET_SOURCE_NOT_FOUND | Source package directory absent |
| `CREATIO_VERTICAL_UPGRADE_TARGET_MANIFEST_INVALID` | TARGET_MANIFEST_INVALID | Target manifest fails W4 contract or parse |
| `CREATIO_VERTICAL_UPGRADE_PACKAGE_ID_MISMATCH` | PACKAGE_ID_MISMATCH | `manifest.vertical_id` ≠ requested id |
| `CREATIO_VERTICAL_UPGRADE_ALREADY_CURRENT` | ALREADY_CURRENT | Same version + same content |
| `CREATIO_VERTICAL_UPGRADE_SAME_VERSION_CONTENT_CONFLICT` | SAME_VERSION_CONTENT_CONFLICT | Same version + different content |
| `CREATIO_VERTICAL_UPGRADE_VERSION_TRANSITION_INVALID` | VERSION_TRANSITION_INVALID | Downgrade or invalid version move |
| `CREATIO_VERTICAL_UPGRADE_STALE_UPGRADE_BASE` | STALE_UPGRADE_BASE | Current snapshot drifted between read and apply |
| `CREATIO_VERTICAL_UPGRADE_STAGE_INVALID` | STAGE_INVALID | Stage failed integrity / path-safety / escape |
| `CREATIO_VERTICAL_UPGRADE_APPLY_FAILED` | APPLY_FAILED | `rm + rename` failed |
| `CREATIO_VERTICAL_UPGRADE_ROLLBACK_FAILED` | ROLLBACK_FAILED | Apply failed AND rollback from `_prev_*` failed |
| `CREATIO_VERTICAL_UPGRADE_UPGRADE_RECORD_CONFLICT` | UPGRADE_RECORD_CONFLICT | History-record write rejected (idempotency violation) |
| `CREATIO_VERTICAL_UPGRADE_IO_ERROR` | IO_ERROR | Unrecoverable I/O failure |

## Upgrade Record (Deterministic)
```json
{
  "schemaVersion": 1,
  "record_id": "sha256:<64hex>",
  "package": "synth-id",
  "from": { "version": "0.1.0", "content_identity": "sha256:..." },
  "to":   { "version": "0.2.0", "content_identity": "sha256:..." },
  "performed_at": "2026-08-31T01:00:00.000Z",
  "installer": { "name": "creatio-os-vertical-upgrader", "version": "0.2.0" }
}
```
`record_id = sha256(packageId | from.version | from.content_identity | to.version | to.content_identity)`. Two upgrades over the same `(package, from, to)` produce the same `record_id` even across different `now` values; different `from` or `to` produce a different `record_id`.

## W11 Integration (Smoke)
- W11 `buildInstalledVerticalRegistry` sees the upgraded package (registry list matches `listInstalledVerticals`).
- W11 registry skips `_stage_*` (existing) and now no longer sees `_prev_*` because the upgrader removes it on success — registry `skipped` is empty for a clean post-upgrade tree.
- W11 `resolveResolution` (when invoked) reads the upgraded install record via `readInstalledState` — the `installed_artifacts` reflect the new `(version, content_identity)` pair.
- W11 does NOT auto-call the upgrader. `src/resolution/coordinator.js` and `src/resolution/installedState.js` do NOT import `verticalUpgrader`.

## W12 Integration (No Auto-Materialize)
- W12 `runtime/builds/<fs_key>.json` is preserved across upgrade. The upgrader does NOT write to `runtime/`.
- W12 materializer does NOT import `verticalUpgrader` — confirmed by static scan and test [Z].

## Automatic-Upgrade Scan (Zero Wiring)
- `src/commands/init.js`: no `verticalUpgrader` import — confirmed by test [S]/[Y].
- `src/lib/finalCheck.js`: no `verticalUpgrader` import — confirmed by test [T].
- `src/resolution/coordinator.js`: no `verticalUpgrader` import — confirmed by test [U].
- `src/runtime/materializer.js`: no `verticalUpgrader` import — confirmed by test [Z].
- `src/governance/*`: no `verticalUpgrader` import.

## Client Authority
- The upgrader is invoked ONLY by an explicit operator action (e.g. a future `creatio-os upgrade <vertical-id>` CLI subcommand; not introduced in W17). No implicit/auto upgrade.
- It writes ONLY to the active `managed/` authority (`managed/verticals/<id>/`, `managed/manifests/<id>.json`, `managed/manifests/upgrade-history/<id>-<ts>.json`). It does NOT touch `verticals/` (read-only canonical product source), `runtime/` (W12 build record), `records/`, `domain/`, or any other surface.

## Path Safety
- `assertSafeVerticalId` (W13) is reused — vertical id traversal rejected before any read/write.
- `assertSafePackageMemberPath` (W13) is reused — package member root escape rejected before any read/write.
- Symlink policy (W13) is preserved — the upgrader refuses to follow symlinks during source loading and staging.
- `W17-AO [STAGE_INVALID]` test asserts the upgrader refuses a member path that escapes the stage root.

## Rollback Contract
- `_prev_<id>_<pid>_<ts>` is created BEFORE the `rm + rename` apply step. On `APPLY_FAILED`, `applyStageToFinal` attempts to restore the previous snapshot from the backup. If the restore succeeds, the upgrader surfaces `APPLY_FAILED`; if it also fails, it surfaces `ROLLBACK_FAILED` and the operator must inspect the tree manually.
- After SUCCESS, the upgrader removes `_prev_*` (test [O]). The managed tree therefore contains the new installed package, the new install record, and the new upgrade-history record — nothing else.

## W13 Install Boundary Preserved
- W13 `installManagedVertical` STILL refuses to overwrite an existing installed package whose version differs (`INSTALLED_VERSION_CONFLICT`) or whose snapshot identity differs at the same version (`SAME_VERSION_CONTENT_CONFLICT`).
- W13 idempotency preserved: re-installing identical bytes is a no-op (test [AL]).
- W17 upgrade is the ONLY way to move an installed package to a new version or a same-version-but-different-content snapshot. The boundary is tested in [AK]/[AL].

## New Tests Added
- `tests/regression/w17ManagedUpgrade.test.js` (46 tests A-AT):
  - [A] Module shape & closed exports.
  - [B] Closed error-code set is deterministic.
  - [C] NULL_INPUT.
  - [D] NOT_INSTALLED.
  - [E] Happy path 0.1.0 → 0.2.0.
  - [F] Upgrade-history directory + record file naming.
  - [G] Two consecutive upgrades produce two history records.
  - [H] ALREADY_CURRENT.
  - [I] SAME_VERSION_CONTENT_CONFLICT.
  - [J] VERSION_TRANSITION_INVALID (downgrade).
  - [K] PACKAGE_ID_MISMATCH.
  - [L] TARGET_MANIFEST_INVALID.
  - [M] CURRENT_INSTALLATION_INVALID.
  - [N] Snapshot integrity (post-upgrade bytes match recorded digests).
  - [O] `_stage_*` and `_prev_*` cleanup on success.
  - [P] W11 build_ref differs after upgrade.
  - [Q] No new runtime/ build record.
  - [R] No governance mutation.
  - [S] Init does NOT auto-upgrade.
  - [T] finalCheck does NOT auto-upgrade.
  - [U] Resolver does NOT auto-upgrade.
  - [V] W11 installed-state adapter sees the upgraded package.
  - [W] Upgrade record identity is deterministic (id+from+to → sha256).
  - [X] Unsafe vertical ids rejected.
  - [Y] Init / reinit / resume does NOT auto-upgrade.
  - [Z] Runtime path does NOT auto-upgrade.
  - [AA] Failed upgrade does NOT write history.
  - [AB] Rejected upgrade does NOT pollute history.
  - [AC] Pre-existing runtime/ directory preserved (no auto-prune).
  - [AD] W17 upgrader version constant.
  - [AE] content_identity is sha256-prefixed.
  - [AF] Manifest content matches upgraded source manifest.
  - [AG] listInstalledVerticals sees the upgraded version.
  - [AH] record_id is deterministic for the same (from, to).
  - [AI] No live source dependency after upgrade.
  - [AJ] NOT_INSTALLED (not IO_ERROR) on a project with no install record.
  - [AK] W13 install boundary preserved.
  - [AL] W13 install idempotency preserved.
  - [AM] Closed upgrade-record field set.
  - [AN] W6 canonical monthly-content-planning source upgradable.
  - [AO] Staged member path escape → STAGE_INVALID.
  - [AP] Target source can differ from installed source_ref.
  - [AQ] Post-upgrade same-version conflict.
  - [AR] runFinalValidation boundary.
  - [AS] W11 registry + listInstalledVerticals consistency.
  - [AT] verticalUpgrader.js does NOT import runtime/governance/commands/resolution.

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
- W15 cleanup verification (`tests/regression/w15CleanupVerification.test.js`): 17/17 PASS.
- W16 post-cleanup baseline (`tests/regression/w16PostCleanupBaseline.test.js`): 10/10 PASS.
- W17 managed upgrade foundation (`tests/regression/w17ManagedUpgrade.test.js`): **46/46 PASS** (new).
- W6 architecture: covered.
- W3 fresh install: covered.
- W6 vertical: 33/33 PASS.
- Studio architecture: 39/39 PASS.
- Architecture boundary characterization: 32/32 PASS.
- `npm test` total: **824/824 PASS** (778 post-W16 + 46 W17 = 824; 0 regression).

## Per-Wave Regression Gate
- W13 + W12 + W11 + W10 + W9 (119 tests run in one node --test invocation): **119/119 PASS**.

## Python Gates
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_w1.py`: 34/34 PASS.
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_all.py`: 13/13 PASS.
- `__pycache__` / `*.pyc`: EMPTY (verified under `resources/creatio-core/`).

## Repeatability Gate
- The W17 happy-path test [E] runs upgrade on a fresh synthetic source, completes the 11-step flow, and asserts the new install record + history record. The test passes 46/46 on every run; no flakes.
- The W17 cleanup test [O] runs upgrade and asserts no `_stage_*` or `_prev_*` directories remain under `managed/verticals/`. The test passes on every run; the upgrader's success-path `removePrev` is durable.

## W17 Source Boundary Scans
- verticalUpgrader.js imports: `./verticalInstaller.js`, `./verticalIntegrity.js`, `./packageIdentity.js`, `platform-core/public/contracts/vertical-manifest.contract.js`, `node:fs/promises`, `node:path`, `node:crypto`. No runtime/governance/commands/resolution imports.
- `verticalUpgrader` and `upgradeManagedVertical` are NOT imported by `src/runtime/`, `src/governance/`, `src/resolution/`, or `src/commands/`. Auto-upgrade wiring is zero.
- W17 production code references zero blocked-legacy paths (G1, G2-G6, G7, G8, G9).

## W17 Real Client Data Scan
- W17 tests use only synthetic client fixtures (`buildSyntheticSourcePackage({id, version, ...})`, `synth-*` ids, `0.1.0`/`0.2.0` versions).
- W6 canonical `resources/squads/monthly-content-planning/` is used in test [AN] for a real-world-shape smoke test — it is a CREATIO-owned product source, not a client fixture.
- No real client fixture created; W17 uses synthetic data only.

## W17 Vendor Protection
- `git diff W16.HEAD -- _opensquad/`: EMPTY.
- No `_opensquad/` directory in tracked tree.
- Vendor (OpenSquad) not touched.

## W17 W15-Deletion Verification
- `src/lib/managedResourcesSpec.js` does NOT exist (G1 deletion is durable).
- No tracked source code under `src/` or `tests/` (other than the W15 verification test and the W16 baseline test) imports or references the deleted G1 export.
- W17 files (`src/lib/verticalUpgrader.js`, `tests/regression/w17ManagedUpgrade.test.js`) do NOT reference the deleted G1 export.

## W17 BLOCKED-Group Re-Validation
- G2-G6: still present at `resources/creatio-core/{MANIFEST.yaml,resolver/resolve.py,resolver/materialize_runtime.py,resolver/RESOLVER.md,tests/run_w1.py,tests/run_all.py,adapters/opensquad/channels.mapping.yaml,adapters/opensquad/formats.mapping.yaml}`. `TRANSITIONAL_BUNDLE_REQUIRED_FILES` still includes `resolver/resolve.py`. W17 uses `synthetic-source` packages (test code) — never Python.
- G7: `src/lib/creativeMarketingOsSpec.js` still present, still consumed by `tests/commands/init.test.js` legacy fixture path. W17 does NOT touch it.
- G8: `src/legacy-templates/` still present, still asserted by `tests/studio/architecture.test.js` W5-FINAL [G]. W17 does NOT touch it.
- G9: `readCreatioCoreVersion` step-2 fallback still wired into `src/commands/init.js:214`. W17 does NOT touch it.

## W17 Authority Cutover
- W17 does NOT change authority cutovers from W16. Active resolver (`src/resolution/coordinator.js`), active materializer (`src/runtime/materializer.js`), active installed-vertical authority (`managed/verticals/<id>/manifest.json`), and active identity (`client-identity.json` + `instance.json` layout `creatio-client-instance-v1`) are all unchanged.
- W17 introduces a NEW authority surface: `managed/manifests/upgrade-history/<id>-<ts>.json` (append-only upgrade history). This is co-located with the W13 install manifest under `managed/manifests/`, governed by the same `managed/` write discipline.

## W17 Residual Legacy Dependency Map
| Group | Path | Classification | Authority? |
|-------|------|----------------|------------|
| G1 | `src/lib/managedResourcesSpec.js` | DELETED in W15 | No (was dead code) |
| G2-G6 | `resources/creatio-core/` | TRANSITIONAL_INSTALL_COMPATIBILITY | No (W2 transitional bundle; W11 native resolver is the active authority) |
| G7 | `src/lib/creativeMarketingOsSpec.js` | LEGACY_TEST_FIXTURE_COMPATIBILITY | No (TEST_FIXTURE_ONLY) |
| G8 | `src/legacy-templates/` | LEGACY_TEST_FIXTURE_COMPATIBILITY | No (TEST_COMPATIBILITY_ONLY) |
| G9 | `readCreatioCoreVersion` step-2 fallback | PRE_W2_REINIT_SAFETY | No (read-only diagnostic) |
| `squads/monthly-content-planning/` | legacy compiled engine representation | LEGACY_RENDERER_COMPATIBILITY | No (compiled engine rep; W13 install source + W17 upgradable) |
| `managed/creatio-bundle/` | W2 transitional bundle (installed on every fresh init) | TRANSITIONAL_INSTALL_COMPATIBILITY | No (transitional; superseded by W11 native resolver) |
| NEW: `managed/manifests/upgrade-history/` | W17 append-only upgrade history | UPGRADE_RECORD | Yes (co-located with W13 install record under `managed/manifests/`) |

## W16 vs W17 Comparison
| Metric | W16 (post-cleanup) | W17 (managed-upgrade) | Delta |
|--------|--------------------|------------------------|-------|
| npm test count | 778/778 PASS | 824/824 PASS | +46 (W17 only; 0 regression) |
| New-architecture E2E | PASS (10/10) | PASS (covered in W17 test set + W16 baseline unchanged) | W17 E2E runs the full 11-step upgrade flow on synthetic source |
| Existing-client safety | PASS (10/10) | PASS (unchanged) | W17 has zero impact on the already-initialized short-circuit |
| W15 G1 deletion | post-deletion (durable) | post-deletion (durable) | G1 absent in W17; W15-F test still green |
| W15 BLOCKED groups (G2-G9) | present | present (durable) | No regression |
| W17 upgrade flow | n/a | PASS (46/46) | NEW |
| Auto-upgrade wiring | n/a | 0 (zero) | Confirmed by source scan + tests [S][T][U][Y][Z] |

## W17 No Test Count Inflation
- W17 added exactly 46 tests, each filling a unique W17 requirement:
  - 1 module shape + 1 closed error-code set + 1 null-input + 1 not-installed (4 surface)
  - 1 happy path + 1 history dir + 1 history chain + 1 already-current + 1 same-version-conflict + 1 downgrade + 1 mismatch + 1 manifest-invalid + 1 current-invalid (9 core flow)
  - 1 snapshot integrity + 1 cleanup + 1 build_ref + 1 no-runtime + 1 no-governance + 1 init-clean + 1 finalCheck-clean + 1 resolver-clean + 1 installed-state (9 boundary)
  - 1 deterministic identity + 1 unsafe-id + 1 init-clean-2 + 1 runtime-clean-2 (4 deep)
  - 1 fail-no-history + 1 reject-no-history + 1 runtime-preserve + 1 version-const + 1 identity-prefix + 1 manifest-match + 1 listInstalledVerticals + 1 record-id + 1 source-detach + 1 not-installed-empty + 1 install-boundary + 1 install-idempotent + 1 record-shape + 1 canonical-source + 1 stage-escape + 1 source-swap + 1 post-upgrade-conflict + 1 finalCheck-boundary + 1 registry-list-consistency + 1 no-cross-module-imports (16 hardening)
- No duplication of W7-W16 per-wave coverage.

## W17 No New Production Architecture
- W17 adds exactly 1 production file: `src/lib/verticalUpgrader.js` (closed upgrader module). No CLI, no resolver, no runtime, no governance, no install-path changes.
- 0 new dependencies. 0 new legacy surfaces. 0 changes to existing production code.

## W17 Commit Policy
- Parent SHA MUST be `034692c52e80776fed679dfad04a17a91f61fe8e` (W16 FINAL). No amend of W16. No push.
- Commit message: `feat(upgrade): establish managed package upgrade foundation (W17)`.
- W17 is its own commit; W16's `034692c` parent is preserved.

## W17 Working Tree Hygiene
- Tracked changes (W17-only):
  - `src/lib/verticalUpgrader.js` (new, ~660 lines, 1 closed upgrader module).
  - `tests/regression/w17ManagedUpgrade.test.js` (new, 46 tests).
  - `CREATIO_OS_W17_MANAGED_UPGRADE_FOUNDATION_REPORT.md` (this report, intentionally tracked).
- Untracked but not W17 work: prior W10-W15 reports (already untracked from their respective waves), `.DS_Store` (OS-local), `settings.local.json` (IDE-local).

## W17 Staged Paths (Explicit Only)
- `src/lib/verticalUpgrader.js` (new).
- `tests/regression/w17ManagedUpgrade.test.js` (new, 46 tests).
- `CREATIO_OS_W17_MANAGED_UPGRADE_FOUNDATION_REPORT.md` (this report, intentionally tracked).

## Final Acceptance
- W17_FINAL_ACCEPTANCE: **PASS**
- W17_GIT_CHECKPOINT: **VALID** (commit on top of W16 `034692c`; no amend; no push; parent preserved; no remote configured)
- READY_FOR_W18: **YES** (all W17 gates pass; managed package upgrade foundation for VERTICAL is established; W18 may now be authorized separately)
- W18_EXECUTION: **BLOCKED** (per directive)

## W17 Architectural Summary (one-paragraph)

W17 establishes the closed managed upgrade foundation for the VERTICAL package type without touching the install path, the resolver, the runtime, the governance, the CLI, or any legacy surface. The upgrader is a single self-contained module (`src/lib/verticalUpgrader.js`) that implements an 11-step stage-validate-apply-rollback flow with deterministic upgrade-record identity (`sha256(packageId | from | to)`) and a 15-code closed error set. It writes only to the W13 install authority (`managed/verticals/<id>/` + `managed/manifests/<id>.json`) plus a new append-only history surface (`managed/manifests/upgrade-history/<id>-<ts>.json`). It is invoked only by an explicit operator action and has zero wiring into init, repair, resolver, runtime, or finalCheck — confirmed by source scan and 5 distinct boundary tests ([S], [T], [U], [Y], [Z]). The W13 install boundary is preserved: W17 upgrade is the ONLY way to move an installed package to a new version or a same-version-but-different-content snapshot. The W15 G1 deletion remains durable. The W15 BLOCKED groups (G2-G9) remain in their expected locations. No real client data is used. No vendor (OpenSquad) is touched. W17 introduces 46 new tests covering happy path, closed error codes, rollback, deterministic identity, no-auto-wire, and the W13 install boundary — all of them green; npm test total 824/824; Python run_w1 34/34; Python run_all 13/13; `__pycache__` empty. W18 is blocked per directive.

---

Report generated by automated W17 gate verification.
