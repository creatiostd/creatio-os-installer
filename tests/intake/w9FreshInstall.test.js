// W9 — tests/intake/w9FreshInstall.test.js
// End-to-end: fresh-install via W3 spec, then run intake against a
// synthetic source tree. Verifies that the W9 substructure is
// materialised by the W3 renderer, that intake acquires through the
// W8 Local FS adapter, and that the resulting records/index are
// consistent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  CREATIO_INSTANCE_SPEC,
  scaffoldInstance,
} from '../../src/lib/instanceSpec.js';
import { runIntake } from '../../src/intake/intakeOrchestrator.js';
import { deriveDeclarationId } from '../../src/intake/sourceDeclaration.js';
import { rebuildIndex, validateIndexShape } from '../../src/intake/derivedEvidenceIndex.js';
import { validateIntakeRunRecord } from '../../src/intake/intakeHistory.js';
import { acquireFromLocalFs } from '../../src/intake/localFsAcquisition.js';
import { validateSourceRecord } from '../../platform-core/public/contracts/source-record.contract.js';
import { validateEvidenceObservation } from '../../platform-core/public/contracts/evidence-observation.contract.js';
import { validateInterpretation } from '../../platform-core/public/contracts/interpretation.contract.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(__dirname, '..', '..', 'studio', 'context-templates');
const NOW = '2026-08-31T00:00:00.000Z';

test('W9 E2E: fresh-install scaffold -> intake -> records -> rebuildable index', async () => {
  // 1. Lay out a synthetic source tree OUTSIDE the instance.
  const sourceTree = await mkdtemp(join(tmpdir(), 'creatio-os-w9-source-'));
  await mkdir(join(sourceTree, 'domain', 'source-material'), { recursive: true });
  const SOURCE_REL = 'domain/source-material/brand-brief.md';
  await writeFile(join(sourceTree, SOURCE_REL), 'Brand: Acme Co.\n', 'utf-8');

  // 2. Build a separate instance root. We use the source tree as
  //    the adapter's filesystem root, which means declarations point
  //    into the source tree by relative path.
  const instanceRoot = await mkdtemp(join(tmpdir(), 'creatio-os-w9-instance-'));
  await scaffoldInstance(instanceRoot, CREATIO_INSTANCE_SPEC, {
    templatesDir,
    skillReferencesDir: null,
    vars: { client: { name: 'Acme Co', brand: 'Acme' } },
  });

  // 3. Verify the W9 substructure is materialised.
  for (const sub of [
    'records/evidence/source',
    'records/evidence/observations',
    'records/evidence/interpretations',
    'records/annotations',
    'intake/sources',
    'intake/inventory',
    'intake/history',
    'intake/context-inputs',
    'derived/evidence-index',
  ]) {
    const s = await stat(join(instanceRoot, sub));
    assert.ok(s.isDirectory(), `W9 substructure missing: ${sub}/`);
  }

  // 4. Build a declaration pointing at the source-tree-relative path.
  const decls = [
    {
      declaration_id: deriveDeclarationId('local-fs', SOURCE_REL, 'single'),
      adapter_id: 'local-fs',
      source_ref: SOURCE_REL,
      scope: 'single',
      declared_at: NOW,
      declared_by: 'operator@example.com',
      notes: 'synthetic W9 e2e',
    },
  ];

  // 5. Run intake using sourceTree as the adapter's root.
  //    The orchestrator passes `instanceRoot` to the adapter, so we
  //    run with a custom acquirer that uses sourceTree instead.
  const r = await runIntake(
    instanceRoot,
    { acquire: (_rootIgnored, rel) => acquireFromLocalFs(sourceTree, rel), adapterId: 'local-fs' },
    { declarations: decls },
    NOW,
  );
  assert.equal(r.status, 'ok', `errors=${JSON.stringify(r.errors)}`);

  // 6. Records exist on disk under instanceRoot.
  const srPath = join(instanceRoot, 'records', 'evidence', 'source', `${r.results[0].source_record_id}.json`);
  const obsPath = join(instanceRoot, 'records', 'evidence', 'observations', `${r.results[0].observation_id}.json`);
  assert.equal(validateSourceRecord(JSON.parse(await readFile(srPath, 'utf-8'))).ok, true);
  assert.equal(validateEvidenceObservation(JSON.parse(await readFile(obsPath, 'utf-8'))).ok, true);

  // 7. Run record is on disk and valid.
  const histDir = join(instanceRoot, 'intake', 'history');
  const histFiles = await readdir(histDir);
  assert.equal(histFiles.length, 1);
  const runRec = JSON.parse(await readFile(join(histDir, histFiles[0]), 'utf-8'));
  assert.equal(validateIntakeRunRecord(runRec).ok, true);

  // 8. Index is rebuildable from records/evidence/.
  const idx = await rebuildIndex({
    recordsRoot: join(instanceRoot, 'records', 'evidence'),
    now: NOW,
    validators: { sourceRecord: validateSourceRecord, observation: validateEvidenceObservation, interpretation: validateInterpretation },
  });
  assert.equal(validateIndexShape(idx).ok, true);
  assert.equal(idx.summary.counts.source_records, 1);
  assert.equal(idx.summary.counts.observations, 1);
  assert.equal(idx.summary.counts.interpretations, 0);
});
