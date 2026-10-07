# Independent review — candidate-v1

**Verdict: REVISE. Human acceptance remains pending.** One reproduced P2 defect; no code changes or execution approval.

Reviewer: Anscombe (`01a11750-9e10-7373-ab36-6254d77b8fa0`), separately assigned from coordinator/creator `01a10c18-68b3-7df2-8f0d-bf964e87731a`; identities recorded in `actors.json`. No subagents.

Started **2026-10-07T17:02:22+00:00**; finished **2026-10-07T17:09:13.479061+00:00**; actual review duration **411.479 seconds**. Start is the first reviewer clock observation, after dispatch; finish is evidence/verdict completion immediately before artifact writing.

## Scope and controls

Reviewed only `candidate-v1.patch` and its five files against `SPEC.md` and `docs/superpowers/plans/2026-10-07-upgrade-history-warning.md`. Read repository instructions, implementation control/continuity, active checkpoint handoff and approval/activation records, both requested specialist skills (v0.2.0-experimental), and `requesting-code-review/code-reviewer.md`. Used live source and Serena on the selected worktree; no Graphify graph exists there. Git status showed substantial prior changes, which were excluded.

The saved `before/` files, not branch HEAD, define this task's baseline. All four baseline hashes match `initial-state.json`; the reconstructed five-file diff exactly matches the frozen patch. All five live candidate hashes matched at entry and closing verification. HEAD: `afc4a81047d4d35edc3fd31c930f85d8f74003ed`, branch `cru1-prep-corrective`.

## F1 — P2 / medium: downstream index failure discards committed upgrade warning

**Locator:** `src/lib/instanceUpdater.js:62`, with the preceding await at lines 59–60 and CLI handling at `bin/creatio-os.js:113–120`.

**Trigger:** A disposable initialized instance has Studio `0.0.1-delivery-fixture`, the recognized legacy V1 workspace index, and an available target `0.2.0-experimental`. Make the exact fixed-time history JSON destination a directory, leaving its parent available for the operation marker. Make `workspace/README.md` readable but not writable (`chmod 0444`). Planning succeeds with both `refresh-workspace-index` and `upgrade-managed-studio` actions. No race or filesystem mock is needed.

**Observed and reproduced:** The Studio upgrade commits and returns the history warning internally. The subsequent index write fails with `EACCES`, before the new return statement propagates `result.warnings`. The API throws an error with neither `warnings` nor `result`. The real CLI exits **1**, has empty stdout, and prints only:

```text
Falha na atualização: EACCES: permission denied, open <temporary-instance>/workspace/README.md
```

The installed version is nevertheless `0.2.0-experimental`, integrity is valid, the client marker survives, and the missing-history collision remains. The API probe also confirms exactly one previous snapshot. Neither API nor CLI exposes the pending audit or no-replay guidance. Evidence: **E3/E4** in `review.json`; the complete executable reproducer is embedded there.

**Expected:** Preserve the committed Studio result and warning through downstream failure handling; the CLI should explain the applied Studio and missing history alongside the separate index failure. Exit 1 can remain appropriate for that separate failure. No rollback, replay, automatic repair, or new recovery command is requested.

**Why substantive:** SPEC acceptance 1–3 and the plan explicitly require warning propagation across API/CLI boundaries. The index failure path predates this patch, but the newly promised warning is lost on that supported path. This is an incomplete guarantee in this candidate, not a request to redesign transactions. The two-failure trigger limits severity to P2; no incidence estimate is claimed.

**Minimal corrective evidence:** Carry the committed result/warnings in a structured partial failure or downstream error and render them in the CLI. Add API/real-CLI regression assertions for the compound trigger, retained committed state and warning, and absence of automatic replay. F1 remains unresolved and needs coordinator disposition plus independent verification on the next frozen revision.

## Verification and test validity

- **19/19 PASS**, exit 0: `node --test tests/installer/v1c1StudioUpgradeIntegrity.test.js tests/commands/updateHistoryWarning.test.js` (1463.843167 ms).
- **5/5 PASS**, exit 0: `node --test tests/commands/instanceLifecycle.test.js` (204.817667 ms).
- **4/4 reviewer probes PASS**, exit 0 (1530.213792 ms). Two assert the observed F1 failure through API/CLI; they are successful reproductions, not proof that F1 is fixed. Two verify blocked CLI behavior and a no-op following a history-warning invocation.

Node `v24.19.0`, Darwin. Instances were created under the OS temporary root with `runInit`; OpenSquad was stubbed only during setup. Actual filesystem operations and child CLI processes executed. History collision is on the record path, so marker creation succeeds and the failure occurs after commit. Clock injection chooses that path; it does not fake a successful upgrade or a filesystem error. The successful `execFile` calls prove exit 0 in the ordinary warning and normal paths.

Existing tests independently passed for normal history, applied-with-warning, previous snapshot/client bytes, valid new integrity, preview, direct-upgrader no-op/conflict and other blocks. The new probes additionally show that an unknown workspace index blocks before applying, and an explicit subsequent invocation after a warning preserves install-record bytes and snapshot/history directory entries while returning no-op. Isolated history warnings contain no raw filesystem message, path or stack; the implementation uses a constant message and exposes only `causeCode` in the API warning. Code inspection found no history-catch rollback or replay.

The coordinator's corrected red log contains four expected missing-warning failures; its green log contains 26/26, including two continuity tests not rerun by this reviewer. Those records were inspected, not regenerated against a copied baseline. The earlier fixture correction belongs to the coordinator and is not a specialist contribution. The candidate tests are real and useful; their material gap is the compound failure F1.

## Added evidence and limits

This review adds one concrete warning-loss counterexample across API and real CLI, plus independent blocked/no-op checks and frozen revision verification. It does not establish specialist superiority, an A/B causal benefit, or a corrected implementation. Full regression and measurement remain with the coordinator.

Not independently verified: full regression outcome; actual client/production installations; Windows or network filesystems; disk-full/partial history writes; crashes; concurrency; malicious symlinks; failed marker cleanup; injected code-less/non-Error exceptions (fallback inspected only). All upgrade writes were confined to disposable instances. The only repository deliverables written are `review.json` and `review.md`.

## Declined to judge

- Persistent history reconciliation or recovery CLI: explicitly excluded by the invocation-only SPEC.
- General updater transaction/rollback redesign: outside this patch; F1 only asks that known committed results survive error handling.
- Global sanitization of preexisting fatal-error messages: the observed raw index path is context for F1, not a separate newly introduced leak finding.
- CLI wording/style, nested ternary, causeCode display and extra documentation: polish without demonstrated impact.
- Unrelated branch changes and production activation: outside scope and authority.

## Checked SHA-256 values

| Candidate file | SHA-256 |
| --- | --- |
| `src/lib/studioUpgrader.js` | `3dfe8f34e1204c7e65946b733ea538cfa62f5ebd9eb507e82059402fa172802e` |
| `src/lib/instanceUpdater.js` | `d55be7f89c6f759e28eb55963e69f2805175784223fcddbf3e80647b52f51f03` |
| `bin/creatio-os.js` | `57f35d2aa5083188fd22328726b7ba6e7aa2c6b7e17d70008d67f700e6dc5599` |
| `tests/installer/v1c1StudioUpgradeIntegrity.test.js` | `bbcd7e4f2281a68a0557752ad1ed60d0028118fd4455956dbe02ba1ce6b3c4eb` |
| `tests/commands/updateHistoryWarning.test.js` | `104ace824293bca7d181ef71f20808491a254cdef9ce2866800dceb9a5c6d79f` |

| Frozen artifact / requirement | SHA-256 |
| --- | --- |
| `candidate-v1.patch` | `7c0c4bfbee9276f1be467448fb0bfd82fea906150ad2dc8411a5827d04834c7f` |
| `candidate-v1.json` | `3103e896adbc653fb2536e9dc5064bf5605c99b1195b0a39a6fd9b787a45a78f` |
| `SPEC.md` | `8f9f818e313bb6c26bd5ff7dbd3280b0d0e328e2b57b793807a3e7c1f7f05a2f` |
| `docs/superpowers/plans/2026-10-07-upgrade-history-warning.md` | `953eda2ac162ca510954bb8973ba8b36ccecf9139fd51be13e013732e84c706a` |

**Decision boundary:** REVISE for F1. Human disposition and final acceptance pending with workspace-owner. This review grants no execution, release, production activation, or client-write authority.

## Coordinator completion update

After review evidence completion, the coordinator reported **2673/2673 full regression PASS** and **26/26 focused PASS**. These are coordinator-reported results, not additional reviewer executions. No full suite was repeated. F1 remains reproduced and outside those green assertions; the recommendation remains REVISE. All four reviewer probes had completed before the original report was written.
