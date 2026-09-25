// W3 — Instance Spec
// ============================================================================
// W3 binds the **fresh-install** contract to the Creatio-owned client
// instance surface. The spec is a closed list of structural rows that the
// generic renderer in `scaffold.js` consumes.
//
// W10 added the governance substructure under records/ and split
// candidates/history/decisions/approvals into distinct roots. The
// W3 renderer is unchanged: governance dirs are mkdir-only and empty
// until a candidate/decision/approval/promotion is written.
//
// Top-level surface (6 generic structural roots):
//   managed/      (managed packages + transitional bundle + install record)
//   domain/       (8 typed subroots — see below)
//   records/      (client-owned records)
//   intake/       (raw inbound material)
//   derived/      (computed/derived artifacts)
//   runtime/      (runtime scratch, with runtime/materialized/ as a known
//                  subdir)
//
// domain/ subroots (8):
//   domain/canonical-context/   (15 templated files, rendered from
//                                 studio/context-templates/<group>/<file>.md)
//   domain/source-material/
//   domain/projects/
//   domain/campaigns/
//   domain/assets/
//   domain/references/
//   domain/channels/            (no hardcoded instagram/facebook/etc.
//                                 subdirs — W3 does not pre-commit to
//                                 channel-specific substructure)
//   domain/memory/
//
// The 17 legacy roots (brand, strategy, marketing, communication,
// channels/[instagram,facebook,linkedin,other], design-system, etc.) are
// NOT produced by W3 fresh installs. Existing already-initialized legacy
// projects continue to be read via the legacy spec kept in
// `creativeMarketingOsSpec.js` (historical characterization only).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderTemplate, scaffoldFromSpec } from './scaffold.js';

// Closed list of W3 fresh-install rows.
// `kind` controls how the renderer handles the entry:
//   - 'managed'/'empty'/'domain'  -> mkdir + listed subdirs
//   - 'canonical-context'         -> mkdir + render 15 templated files
export const CREATIO_INSTANCE_SPEC = [
  // 6 generic structural roots.
  { dir: 'managed', kind: 'managed',  subdirs: ['core', 'studio', 'verticals', 'adapters', 'manifests', 'creatio-bundle'] },
  { dir: 'domain',  kind: 'domain' },
  { dir: 'records', kind: 'empty' },
  { dir: 'intake',  kind: 'empty' },
  { dir: 'derived', kind: 'empty' },
  { dir: 'runtime', kind: 'empty', subdirs: ['materialized'] },

  // 8 domain subroots.
  { dir: 'domain/canonical-context', kind: 'canonical-context' },
  { dir: 'domain/source-material',   kind: 'empty' },
  { dir: 'domain/projects',          kind: 'empty' },
  { dir: 'domain/campaigns',         kind: 'empty' },
  { dir: 'domain/assets',            kind: 'empty' },
  { dir: 'domain/references',        kind: 'empty' },
  { dir: 'domain/channels',          kind: 'empty' },
  { dir: 'domain/memory',            kind: 'empty' },

  // W9 — INTAKE + EVIDENCE substructure (mkdir-only).
  // records/evidence/         -> authoritative records (source, observations, interpretations)
  // records/annotations/      -> human annotations
  // intake/sources/           -> source declarations (operator-authored)
  // intake/inventory/         -> per-declaration inventory snapshots (debugging; not evidence)
  // intake/history/           -> operational run history (run-<ephemeral>.json)
  // intake/context-inputs/    -> optional raw input payloads (e.g. Resolver requests); not evidence
  // derived/evidence-index/   -> rebuildable, non-authoritative index
  { dir: 'records/evidence/source',         kind: 'empty' },
  { dir: 'records/evidence/observations',  kind: 'empty' },
  { dir: 'records/evidence/interpretations', kind: 'empty' },
  { dir: 'records/annotations',             kind: 'empty' },
  { dir: 'intake/sources',                  kind: 'empty' },
  { dir: 'intake/inventory',                kind: 'empty' },
  { dir: 'intake/history',                  kind: 'empty' },
  { dir: 'intake/context-inputs',           kind: 'empty' },
  { dir: 'derived/evidence-index',          kind: 'empty' },

  // W10 — GOVERNANCE substructure (mkdir-only). Empty until a
  // candidate/decision/approval/promotion is written. Promotion is
  // the ONLY operation that writes to domain/canonical-context/.
  //
  // records/context/candidates/  -> proposed canonical-context versions
  // records/context/history/     -> immutable history of promotions
  // records/decisions/           -> human/policy decisions (WHY)
  // records/approvals/           -> authorizations bound to candidate_id + content_identity (BINDING)
  { dir: 'records/context/candidates',     kind: 'empty' },
  { dir: 'records/context/history',        kind: 'empty' },
  { dir: 'records/decisions',              kind: 'empty' },
  { dir: 'records/approvals',              kind: 'empty' },
  // PO4 — DELIVERABLE storage. PO4 (Deliverable Model) persists
  // Work-associated durable artifacts at
  // `records/deliverables/<deliverableId>.json`. The shape reuses
  // the Foundation W4 output-deliverable contract (id, type,
  // version, state, created_at, payload_ref + the OPTIONAL
  // instance_ref, build_ref, references, assets, metadata,
  // supersedes) plus the PO4 adapter fields (workId,
  // content_identity, revision, origin, createdAt, updatedAt).
  // PO4 is the only writer of this directory; no other Wave
  // touches it. The directory is mkdir-only on fresh init; the
  // PO4 module also lazy-creates it on the first
  // createDeliverable call, so the spec row is the fresh-install
  // home and the lazy create is the resume / repair home.
  { dir: 'records/deliverables',           kind: 'empty' },
  // PO5 — REVIEW / QA storage. PO5 (Review / QA Layer) persists
  // durable evaluation history at `records/reviews/<reviewId>.json`
  // and `records/qa/<qaId>.json`. Each record is immutable
  // append-only history that targets the exact
  // (deliverableId, content_identity, revision) triple of a
  // registered Deliverable. Both roots are mkdir-only on fresh
  // init; PO5 lazy-creates them on the first
  // createReview / createQaAssessment call. PO5 is the only
  // writer of these directories; no other Wave touches them.
  { dir: 'records/reviews',                kind: 'empty' },
  { dir: 'records/qa',                     kind: 'empty' },
  // PO6 — OPERATIONAL FEEDBACK storage. PO6 (Learning / Operational
  // Feedback layer) persists durable, immutable, append-only source
  // history at `records/operational-feedback/<feedbackId>.json`. Each
  // record attaches an explicit human/system statement to a Work, with
  // an optional subject reference to a Deliverable/Review/QA. The
  // root is mkdir-only on fresh init; the PO6 module lazy-creates it
  // on the first createOperationalFeedback call. PO6 is the only
  // writer of this directory. PO6 does NOT persist Derived Learning
  // anywhere — Learning is on-demand, re-computed deterministically
  // (no derived/learning/ root, no snapshot identity, no algorithm
  // version, no freshness state).
  { dir: 'records/operational-feedback',   kind: 'empty' },
  // Agency evaluation runtime. These are client-instance records; Studio
  // keeps only reusable definitions, contracts, and registries.
  { dir: 'records/evaluations/runs',                kind: 'empty' },
  { dir: 'records/evaluations/benchmarks',          kind: 'empty' },
  { dir: 'records/evaluations/golden-task-reviews', kind: 'empty' },
  { dir: 'records/evaluations/calibrations',        kind: 'empty' },
  { dir: 'records/evaluations/profile-promotions',  kind: 'empty' },
  // Agency adaptive-intelligence bindings. Records hold only opaque tool,
  // adapter, connector, destination, and health-evidence references. Secret
  // material remains owned by the connector or host credential store.
  { dir: 'records/agency/adaptive-bindings',         kind: 'empty' },
];

// The 15 canonical context templates, grouped by source folder. Each
// (group, file) maps:
//   studio/context-templates/<group>/<file>.md
//     -> domain/canonical-context/<group>/<file>.md
//
// This list is hand-curated against the existing studio/context-templates/<group>/
// layout (W5 authoritative source). The vendored Resolver's
// REQUIRED_READ_SET (resources/creatio-core/resolver/resolve.py) reads
// these 15 files. README.md files at each group are documentation only
// and are NOT part of the canonical set.
export const CANONICAL_CONTEXT_GROUPS = [
  { group: 'brand', files: [
    'context.md',
    'positioning.md',
    'audience.md',
    'voice.md',
    'messaging.md',
  ] },
  { group: 'strategy', files: [
    'objectives.md',
    'marketing-strategy.md',
    'communication-strategy.md',
    'content-pillars.md',
  ] },
  { group: 'design-system', files: [
    'foundations.md',
    'colors.md',
    'typography.md',
    'composition.md',
    'photography.md',
    'visual-language.md',
  ] },
];

// Renderer: walks the spec, dispatching each row to the right branch.
// Rows with kind in {managed, empty, domain} go through the generic
// mkdir-only path in scaffoldFromSpec. The 'canonical-context' row is
// handled inline because the source-to-target mapping is specific to
// the W3 spec.
export async function scaffoldInstance(targetDir, spec, { templatesDir, skillReferencesDir, vars }) {
  for (const entry of spec) {
    if (entry.kind === 'canonical-context') {
      const dirPath = join(targetDir, entry.dir);
      await mkdir(dirPath, { recursive: true });
      for (const { group, files } of CANONICAL_CONTEXT_GROUPS) {
        const groupDir = join(dirPath, group);
        await mkdir(groupDir, { recursive: true });
        for (const file of files) {
          const sourcePath = join(templatesDir, group, file);
          const targetPath = join(groupDir, file);
          const raw = await readFile(sourcePath, 'utf-8');
          await writeFile(targetPath, renderTemplate(raw, vars), 'utf-8');
        }
      }
      continue;
    }
  }

  // All non-canonical-context rows are dispatched to the generic
  // scaffoldFromSpec, which now understands the kind switch.
  // Filter out the canonical-context row before delegating because
  // scaffoldFromSpec throws on it (it must be handled by scaffoldInstance).
  await scaffoldFromSpec(
    targetDir,
    spec.filter((e) => e.kind !== 'canonical-context'),
    { templatesDir, skillReferencesDir, vars }
  );
}
