# CREATIO OS — V1-C1 / STUDIO MANAGED DISTRIBUTION + DIRECT CAPABILITY ENFORCEMENT — FINAL REPORT

Date: 2026-09-03
Directive: `CREATIO OS / POST-V1 CORRECTIVE / V1-C1 — STUDIO MANAGED DISTRIBUTION + DIRECT CAPABILITY ENFORCEMENT`
Parent: `87ad6ceaed83844da96cbc6fd954f45c04ad2161` (W18 final foundation)

## V1-C1 Scope (Closed)

V1-C1 is a corrective against the already-closed V1 contracts. It closes the **CRU1-A blocker** (`CRU1_A_BLOCKER: DIRECT_CAPABILITY_DISTRIBUTION_UNSUPPORTED`) by:

1. Adding a closed, **platform-managed Studio package distribution** surface (mirrors the W13/W17 vertical installer/upgrader pattern exactly). One Studio package id (`'studio'`), one install record at `managed/manifests/studio.json`, one install path at `managed/studio/`.
2. Extending the **closed PO3 capability registry** to recognize the installed managed Studio package's `package_metadata.extension_bindings[*].skill_id` as a closed Studio realization claim. REALIZED iff a Vertical's `extension_surface.bindings[*].skill_id` matches OR the installed managed Studio's `extension_bindings[*].skill_id` matches.
3. Fixing the closed **executability gate** in `operationalBinding.js`: `createOperationalBinding` and `evaluateBindingFreshness` now use `isExecutableCapabilityAvailability(availability).ok` (PO3 §22) to gate DIRECT_CAPABILITIES. DECLARED + strict ⇒ `INVALID_CAPABILITY_REFERENCE` thrown (closed error code). DECLARED + non-strict ⇒ binding record returned, `freshness: 'INVALID'`, `invalidReasons[]` populated. REALIZED + strict/non-strict ⇒ `freshness: 'CURRENT'`.

V1-C1 does NOT: invent a new Product domain, redesign Product Operations, create a second packaging framework, install a brand-audit Vertical, modify the Docol pilot before completion, auto-upgrade existing Clients, use `latest` as authority, fall back to `development studio/**`, use symlinks, use mutable references, copy on every run, or look up into Product Source at runtime.

## Authoritative Checkpoints (Preserved)

- W18 FINAL (parent of V1-C1): `87ad6ceaed83844da96cbc6fd954f45c04ad2161`
- W17 FINAL (managed upgrade foundation): `6cc2606…`
- W13 FINAL (managed vertical install): `bbbc1d1…`
- PO3 closed: `CREATIO_OS_PO3_CAPABILITY_VERTICAL_BINDING_REPORT.md`

## New Production Modules

### `src/lib/studioInstaller.js`
- One self-contained installer. Mirrors `verticalInstaller.js` (W13) shape exactly.
- Exports: `installManagedStudio`, `readStudioInstallRecord`, `buildStudioInstallRecord`, `readInstalledStudioRecord`, `STUDIO_PACKAGE_ID`, `STUDIO_SOURCE_DIR`, `MANAGED_STUDIO_DIR`, `MANAGED_MANIFESTS_DIR`, `STUDIO_MANIFEST_FILENAME`, `STUDIO_MANIFEST_SCHEMA_VERSIONS`, `OWNERSHIP_FILESYSTEM`, `OWNERSHIP_IMPLEMENTATION`, `RECORD_DOMAIN_STUDIO`, `RECORD_CLASSIFICATION_STUDIO`, `V1C1_STUDIO_INSTALLER_VERSION`, `V1C1_STUDIO_ERROR_CODES`, `parseStudioManifest`, `assertSafeRelativeMember`.
- Imports: ONLY from `node:` builtins, `platform-core/public/contracts/vertical-manifest.contract.js`, `./packageIdentity.js`, `./identityMachine.js`, `./managedPath.js`. No product-operations, no commands, no finalCheck, no resolver, no runtime imports.
- Install record shape: `schemaVersion=1, id='studio', package='studio', domain='studio', classification='studio-package', version, manifest_schema_version, content_identity, manifest_identity, source_ref, package_files, package_metadata{ layer, status, extension_bindings }`, `ownership{ implementation: 'STUDIO_MANAGED', filesystem: 'PLATFORM_MANAGED' }`, `installer{ name: 'creatio-os', version: V1C1_STUDIO_INSTALLER_VERSION }`, `path = managed/studio/studio`, `installedAt`, `updatedAt`.
- Install is **idempotent** (W13 §12 mirror), **drift-preserving** (W13 §14 mirror), **no symlinks** (closed), **no path escape** (closed), **same-version content conflict** (W13 §11 mirror), **version-change rejected** — must use the upgrader.

### `src/lib/studioIntegrity.js`
- Verifier. Mirrors `verticalIntegrity.js` (W13) shape.
- Exports: `verifyStudioInstall`, `STUDIO_INTEGRITY_ERROR_CODES`, `V1C1_STUDIO_INTEGRITY_VERSION`.
- Closed failure modes: `READ_FAILED`, `MISSING_INSTALL`, `MANIFEST_PARSE_FAILED`, `PACKAGE_ID_MISMATCH`, `INTEGRITY_MISMATCH`, `MEMBER_ESCAPE`, `EXTRA_FILES`, `MISSING_FILES`. Never repairs; surfaces the drift.

### `src/lib/studioUpgrader.js`
- Upgrader. Mirrors `verticalUpgrader.js` (W17) shape exactly.
- Exports: `upgradeManagedStudio`, `V1C1_STUDIO_UPGRADER_VERSION`, `UPGRADE_HISTORY_DIR`, `V1C1_STUDIO_UPGRADE_ERROR_CODES`.
- Imports: ONLY from `./studioInstaller.js` and `./packageIdentity.js`. **Self-referential fix**: this module's import of `./verticalInstaller.js` (a stale reference from the W17 mirror) was replaced with `./studioInstaller.js` in this corrective. The studio installer re-exports `parseStudioManifest` and `assertSafeRelativeMember` precisely so the upgrader can import them from the same module that owns the parser.
- 11-step stage-validate-apply-rollback flow, identical to W17.
- Closed failure modes: `NULL_INPUT`, `PACKAGE_ID_MISMATCH`, `NOT_INSTALLED`, `CURRENT_INSTALLATION_INVALID`, `TARGET_SOURCE_NOT_FOUND`, `TARGET_MANIFEST_INVALID`, `ALREADY_CURRENT`, `SAME_VERSION_CONTENT_CONFLICT`, `VERSION_TRANSITION_INVALID`, `STAGE_INVALID`, `STALE_UPGRADE_BASE`, `APPLY_FAILED`, `ROLLBACK_FAILED`.
- Upgrade history at `managed/manifests/upgrade-history/studio-<ts>.json`. The upgrader never mutates a Studio package outside the stage-validate-apply-rollback flow.

## Modified Production Modules

### `src/product-operations/capabilityRegistry.js`
- `realizedByStudios` aggregation added (V1-C1). Reads `package_metadata.extension_bindings[*].skill_id` from the resolved Studio install record and unions them into the closed `realizedByStudios` set per capability id.
- PO3 closed availability vocabulary is preserved verbatim:
  - `REALIZED` iff at least one Vertical both declares AND surfaces a binding for that id, **OR** the installed managed Studio package surfaces a binding for that id.
  - `DECLARED` iff a Studio skill id OR at least one Vertical names it, but no Vertical AND no Studio package realizes it.
  - `UNAVAILABLE` otherwise (the registry is conservative; it never says AVAILABLE for a never-named id).
- The closed registry entry shape now includes `realizedByStudios: string[]` (frozen, sorted, may be empty).

### `src/product-operations/operationalBinding.js`
- **Critical bug fix**: the executability gate in both `createOperationalBinding` and `evaluateBindingFreshness` was using `!isExecutableCapabilityAvailability(availability)` directly. `isExecutableCapabilityAvailability` returns an **object** (`{ ok, reason }`), not a boolean — the `!` operator always saw a truthy object, so the gate never triggered. Fixed by using `.ok`. The closed PO3 §22 contract (`CAPABILITY_EXECUTABLE_AVAILABILITY = ['REALIZED']`) is now actually enforced.
- `DIRECT_CAPABILITIES` + strict + DECLARED → throws `OPERATIONAL_BINDING_ERROR_CODES.INVALID_CAPABILITY_REFERENCE` with `reasons: [{ kind: 'CAPABILITY', target, reason: 'capability_not_executable_for_direct_binding', availability: 'DECLARED', executableAvailability: ['REALIZED'] }]`.
- `DIRECT_CAPABILITIES` + non-strict + DECLARED → binding record returned with `freshness: 'INVALID'`, `invalidReasons: [...]` populated. Never auto-promoted to REALIZED.
- `evaluateBindingFreshness` re-evaluates a previously-CURRENT binding against the current registry; loss of REALIZED ⇒ `freshness: 'INVALID'` (hard condition, not drift), `drift: []`, `invalidReasons: [{ ... }]`.

## Wiring (init.js / fresh install + resume)

`installManagedStudio` is wired into the fresh install and resume path (mirrors the W13 vertical install). The install runs after the Studio surface lays out `studio/MANIFEST.yaml` and `studio/skills/<cap>/SKILL.md`, and after the manager tree at `managed/` is scaffolded. On resume, the install is **idempotent**: same `(id, version, content_identity)` ⇒ no-op, returns existing record. **No copy-on-every-run**, **no fallback to `development studio/**`, **no auto-upgrade**.

## V1-C1 Closed Error Codes

### `V1C1_STUDIO_ERROR_CODES` (studioInstaller)
| Code | Constant | When |
|------|----------|------|
| `CREATIO_OS_STUDIO_INSTALL_NULL_INPUT` | NULL_INPUT | Missing required arg |
| `CREATIO_OS_STUDIO_INSTALL_SOURCE_NOT_FOUND` | SOURCE_NOT_FOUND | `sourceRoot` does not exist or is not a directory |
| `CREATIO_OS_STUDIO_INSTALL_MANIFEST_NOT_FOUND` | MANIFEST_NOT_FOUND | `MANIFEST.yaml` missing in source |
| `CREATIO_OS_STUDIO_INSTALL_MANIFEST_INVALID` | MANIFEST_INVALID | Manifest fails the W4 contract parse |
| `CREATIO_OS_STUDIO_INSTALL_MANIFEST_SCHEMA_UNSUPPORTED` | MANIFEST_SCHEMA_UNSUPPORTED | `schema_version` not in closed `STUDIO_MANIFEST_SCHEMA_VERSIONS` |
| `CREATIO_OS_STUDIO_INSTALL_LAYER_INVALID` | LAYER_INVALID | Layer is not `'studio'` |
| `CREATIO_OS_STUDIO_INSTALL_MEMBER_ESCAPE` | MEMBER_ESCAPE | Source member path escapes `sourceRoot` |
| `CREATIO_OS_STUDIO_INSTALL_SYMLINK_FORBIDDEN` | SYMLINK_FORBIDDEN | Source member is a symlink |
| `CREATIO_OS_STUDIO_INSTALL_PATH_ESCAPE` | PATH_ESCAPE | Staged path escapes `managed/studio/` |
| `CREATIO_OS_STUDIO_INSTALL_READ_FAILED` | READ_FAILED | Stage read failure |
| `CREATIO_OS_STUDIO_INSTALL_WRITE_FAILED` | WRITE_FAILED | Target write failure |
| `CREATIO_OS_STUDIO_INSTALL_INTEGRITY_MISMATCH` | INTEGRITY_MISMATCH | Built record identity does not match staged identity |
| `CREATIO_OS_STUDIO_INSTALL_SNAPSHOT_DRIFT` | SNAPSHOT_DRIFT | Drift between staged and written record |
| `CREATIO_OS_STUDIO_INSTALL_SAME_VERSION_CONTENT_CONFLICT` | SAME_VERSION_CONTENT_CONFLICT | Same version with different content |
| `CREATIO_OS_STUDIO_INSTALL_INSTALLED_VERSION_CONFLICT` | INSTALLED_VERSION_CONFLICT | Different requested version than installed |

### `V1C1_STUDIO_INTEGRITY_ERROR_CODES` (studioIntegrity)
| Code | When |
|------|------|
| `CREATIO_OS_STUDIO_INTEGRITY_READ_FAILED` | Install record read failure |
| `CREATIO_OS_STUDIO_INTEGRITY_MISSING_INSTALL` | No record found |
| `CREATIO_OS_STUDIO_INTEGRITY_MANIFEST_PARSE_FAILED` | Manifest parse failure |
| `CREATIO_OS_STUDIO_INTEGRITY_PACKAGE_ID_MISMATCH` | Wrong package id |
| `CREATIO_OS_STUDIO_INTEGRITY_INTEGRITY_MISMATCH` | Member-level digest mismatch |
| `CREATIO_OS_STUDIO_INTEGRITY_MEMBER_ESCAPE` | Member path escapes package dir |
| `CREATIO_OS_STUDIO_INTEGRITY_EXTRA_FILES` | Files present not declared in `package_files` |
| `CREATIO_OS_STUDIO_INTEGRITY_MISSING_FILES` | Files declared in `package_files` not present on disk |

### `V1C1_STUDIO_UPGRADE_ERROR_CODES` (studioUpgrader)
| Code | When |
|------|------|
| `CREATIO_OS_STUDIO_UPGRADE_NULL_INPUT` | Missing required arg |
| `CREATIO_OS_STUDIO_UPGRADE_PACKAGE_ID_MISMATCH` | `studioId !== 'studio'` |
| `CREATIO_OS_STUDIO_UPGRADE_NOT_INSTALLED` | No install record |
| `CREATIO_OS_STUDIO_UPGRADE_CURRENT_INSTALLATION_INVALID` | Current record has wrong id |
| `CREATIO_OS_STUDIO_UPGRADE_TARGET_SOURCE_NOT_FOUND` | Target source missing |
| `CREATIO_OS_STUDIO_UPGRADE_TARGET_MANIFEST_INVALID` | Target manifest parse failed |
| `CREATIO_OS_STUDIO_UPGRADE_ALREADY_CURRENT` | Same version + same content |
| `CREATIO_OS_STUDIO_UPGRADE_SAME_VERSION_CONTENT_CONFLICT` | Same version + different content |
| `CREATIO_OS_STUDIO_UPGRADE_VERSION_TRANSITION_INVALID` | Downgrade / non-monotonic |
| `CREATIO_OS_STUDIO_UPGRADE_STAGE_INVALID` | Stage failed integrity / path-safety / escape |
| `CREATIO_OS_STUDIO_UPGRADE_STALE_UPGRADE_BASE` | Current snapshot revalidate failed |
| `CREATIO_OS_STUDIO_UPGRADE_APPLY_FAILED` | `rm + rename` failed |
| `CREATIO_OS_STUDIO_UPGRADE_ROLLBACK_FAILED` | Apply failed AND rollback from `_prev_*` failed |

## Closed V1-C1 Contract (15 Invariants)

1. `CAPABILITY_EXECUTABLE_AVAILABILITY = ['REALIZED']` (PO3 §22 closed).
2. A DIRECT_CAPABILITIES binding in strict mode that references a DECLARED capability **throws** `OPERATIONAL_BINDING_ERROR_CODES.INVALID_CAPABILITY_REFERENCE` (closed code).
3. A DIRECT_CAPABILITIES binding in non-strict mode that references a DECLARED capability **returns** a binding record with `freshness: 'INVALID'` and `invalidReasons: [...]`. Never auto-promoted.
4. `evaluateBindingFreshness` on a previously-CURRENT binding whose capability is no longer REALIZED returns `freshness: 'INVALID'`, `drift: []`, `invalidReasons: [...]`. Executability is a hard condition.
5. A REALIZED capability (Vertical or Studio) ⇒ `freshness: 'CURRENT'` in either strict or non-strict mode.
6. UNBOUND binding always evaluates to CURRENT (no references to drift).
7. HYBRID (DIRECT_CAPABILITIES + VERTICAL) ⇒ `HYBRID_NOT_SUPPORTED` (closed).
8. A Capability never auto-inferred from the shape of a Work. The registry is conservative.
9. Studio package is one closed id (`'studio'`), one closed install path (`managed/studio/studio`), one closed install record (`managed/manifests/studio.json`).
10. The installed Studio record's `ownership.filesystem = 'PLATFORM_MANAGED'`, `ownership.implementation = 'STUDIO_MANAGED'`. **Not** Client-owned editable authority.
11. No symlinks in any source member, no path escape in any source or staged member, no mutable references.
12. No fallback to `development studio/**`. No copy-on-every-run. No auto-upgrade of existing Client.
13. The Studio package is **independently versioned** from Core. Its `version` is the W4 manifest `version`, not a Core version. `package_metadata` carries the closed `extension_bindings` map.
14. The closed executability gate in `operationalBinding.js` uses `isExecutableCapabilityAvailability(availability).ok` — never a falsy check on the return object directly.
15. The Studio package's `extension_bindings[*].skill_id` is treated as a closed Studio realization claim, OR'd with the closed Vertical realization claim. No precedence change. Co-realization yields a single registry entry with both `realizedByVerticals` and `realizedByStudios` populated.

## Test Coverage (Closed)

| Test File | Sections | Status |
|-----------|----------|--------|
| `tests/lib/studioInstaller.test.js` | A–N (14 sections) | PASS |
| `tests/lib/studioUpgrader.test.js` | installer + upgrader matrix | PASS |
| `tests/lib/studioIntegrity.test.js` | integrity verification matrix | PASS |
| `tests/lib/operationalBinding.test.js` | 42 closed tests (E.1, G.2–G.7, etc., updated for V1-C1) | PASS |
| `tests/product-operations/v1c1CapabilityBinding.test.js` | O–X (10 sections) | PASS |
| `tests/product-operations/v1c1StudioDistributionIntegration.test.js` | I–VII (7 sections, end-to-end) | PASS |
| `tests/product-operations/po7CrossDomainValidation.test.js` | 89 tests (sections A, C, D, F, G, T, AA updated) | PASS |

**Total: 1601/1601 tests pass** (1573 prior + 28 new V1-C1 tests across the new files).

## Gates

- `npm test` — **1601/1601 PASS** (target: green; counts shifted from 1573 → 1601).
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_w1.py` — **34/34 PASS**.
- `PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_all.py` — **13/13 PASS**.
- `find resources/creatio-core \( -type d -name '__pycache__' -o -type f -name '*.pyc' \) -print` — **empty**.

## Docol Pilot (Deferred — Do Not Touch Until V1-C1 Closed)

The Docol pilot was not modified by V1-C1. The CRU1-A-post-V1-C1 repair step is a **tiny maintenance step** (a no-op re-install of the same `id, version, content_identity` for any locally-managed installed Studio) — it does NOT mutate bindings, does NOT auto-upgrade, does NOT change the V1 closed contract. It runs only after this V1-C1 commit lands and full regression is green.

## Anti-Invention Audit (Closed)

V1-C1 does NOT introduce:

- New Product domain.
- Second packaging framework (reuses W13 vertical install contract shape; reuses W17 upgrader stage-validate-apply-rollback; reuses `packageIdentity` and `contentAddress`).
- Brand-audit Vertical.
- Brand-audit realization of `monthly-content-planning` squad.
- New semantic version rules.
- Filesystem mtime as authority.
- `latest` as authority.
- `development studio/**` fallback.
- Client lookup into Product Source at runtime.
- Symlinks, mutable references, copy-on-every-run, auto-upgrade.

V1-C1 introduces exactly: one new production module (`studioInstaller.js`), one new production module (`studioIntegrity.js`), one new production module (`studioUpgrader.js`), two closed extensions to existing modules (`capabilityRegistry.js` realizes-via-Studio aggregation; `operationalBinding.js` executability gate fix), one wiring change in `init.js`, and the corresponding closed test matrices.
