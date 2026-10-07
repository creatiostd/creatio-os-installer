# Upgrade History Warning Implementation Plan

> **For agentic workers:** Execute inline with executing-plans; one independent
> review after the tested candidate. Existing authorized worktree is reused.

**Goal:** Expose incomplete audit after a successfully applied Studio upgrade.
**Architecture:** Add warnings to upgrader result, propagate through updater,
render CLI warnings without falsely reporting rollback or triggering retries.
**Tech Stack:** Node.js ESM, node:test, real disposable filesystem fixtures.
**Spec:** docs/evaluations/real-delivery-cycle-v4/SPEC.md

## Global constraints
Preserve all existing work. No commit/push/release, client installation,
production activation or automatic replay. Native-only Desktop unchanged.

## Review focus
- History fails after snapshot and install record have committed.
- Success path remains clean; no false warning.
- Updater and real CLI cannot lose warnings at their boundaries.
- Client content and previous snapshot survive; no recovery implied.
- Raw exception messages/paths are not copied into operator warnings.

## Task 1 — Deliver warning end to end
Files: src/lib/studioUpgrader.js, src/lib/instanceUpdater.js, bin/creatio-os.js;
tests/installer/v1c1StudioUpgradeIntegrity.test.js;
tests/commands/updateHistoryWarning.test.js.

- [ ] Add real-filesystem tests: history destination collision after promotion;
  assert warnings code, retained v2 integrity, previous package and client bytes.
- [ ] Add integration test with disposable initialized instance and CLI process;
  failed history must print warning with successful applied state.
- [ ] Run tests before code and preserve expected failing assertions.
- [ ] Return warnings=[] or one structured warning from upgrader. Propagate
  through applyInstanceUpdate. CLI renders warning and applied-with-warning
  summary; exit remains 0 because installation applied.
- [ ] Run focused and full regression; freeze candidate and dispatch fresh
  independent review using requesting-code-review while preparing measurement.
- [ ] Address substantive findings with reproducer, then record delivery,
  contribution and human acceptance pending.

## Execution ledger
- Baseline: 22/22 focused tests pass before edits.
- Decision: retain current isolated worktree and existing uncommitted scope;
  snapshot initial touched files for precise review. No new checkout or commit.
- Experimental limit: sequential independent review does not prove specialist
  superiority over an equivalent generic reviewer.
