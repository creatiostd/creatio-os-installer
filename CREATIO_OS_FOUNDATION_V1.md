# Creatio OS Foundation V1

> Architecture contract. Defines what the **Creatio OS Foundation** is, the
> authority chain it enforces, and the boundary it draws between Creatio-owned
> substrate, Vertical-owned extension, and client-owned content. Frozen at W18.
>
> This is a **contract**, not a tutorial. It is the single source of truth that
> any post-Foundation wave (W19+) must consult before adding, removing, or
> restructuring anything. The companion validation evidence lives in
> [CREATIO_OS_W18_FINAL_FOUNDATION_REPORT.md](CREATIO_OS_W18_FINAL_FOUNDATION_REPORT.md).

## 1. What "Foundation" means here

The Foundation is the **closed, validated, content-aware runtime substrate** that
sits between a Creatio-installer-managed synthetic client workspace and a
Vertical-defined domain. Foundation:

- does **not** own any concrete Vertical's content, workflow, agents, or
  business policy;
- does **not** own any concrete client's identity, brand, audience, or
  deliverables;
- **does** own: identity primitives, evidence discipline, governance state
  machine, generic resolution, derived materialization, managed install and
  upgrade, the client instance surface, the contract layer that Verticals and
  clients consume, and the vertical/studio model that scopes who-owns-what.

The Foundation is **closed** at V1. Any change to its surface requires a new
Foundation minor (V1.x) with a new validation wave. Major restarts (V2)
require a fresh W0-equivalent.

## 2. The three ownership zones

| Zone                 | Owner              | Lives at                                  | Authority token                              |
| -------------------- | ------------------ | ----------------------------------------- | -------------------------------------------- |
| **Substrate**        | Creatio            | `src/`, `platform-core/`, `resources/`    | `creatio-os` package identity (W2)           |
| **Vertical surface** | Vertical author    | `verticals/<id>/`                         | `manifest.creatio-vertical.json` + registries|
| **Client content**   | The client instance| `<client-root>/domain/`, `records/`, etc. | `client-identity.json` + governance records  |

The Foundation enforces these three zones with hard rules:

- **Substrate → Vertical**: public contract layer only
  (`platform-core/public/`). Vertical source **may not** import from
  `platform-core/internal/` (W6 lock).
- **Substrate → Client**: managed install / upgrade only. Substrate does not
  write client domain content (W3 / W13 / W17 locks).
- **Vertical → Client**: studio bindings only. The vertical surfaces capabilities;
  the client binds the **specific** artifact instance via the governance
  pipeline (W6 / W7 / W10).
- **Client → anything**: the client writes its own domain content into its own
  workspace. It **may not** edit substrate or vertical canonical sources
  (architecture-boundary lock).

## 3. The client instance surface (W3)

A fresh-init client workspace has **exactly**:

- 6 generic structural roots: `managed/`, `domain/`, `records/`, `intake/`,
  `derived/`, `runtime/`
- 8 `domain/` subroots: `canonical-context/`, `source-material/`, `projects/`,
  `campaigns/`, `assets/`, `references/`, `channels/`, `memory/`
- 1 runtime subroot: `runtime/materialized/`
- 15 canonical templates under `domain/canonical-context/{brand,strategy,design-system}/`
- 2 root files: `instance.json`, `client-identity.json`
- 1 transitional manifest: `.creatio-os.json`

The 17-root legacy surface (`brand/`, `strategy/`, `moodboards/`,
`channels/instagram/`, etc.) **does not exist** in fresh installs. Legacy
already-initialized projects are not destructively migrated (W3 §10).

## 4. The managed surface (W2 / W13 / W17)

| Path                                           | Authority                                  | Mutable by                    |
| ---------------------------------------------- | ------------------------------------------ | ----------------------------- |
| `managed/manifests/<package-id>.json`          | Install record (one per package)           | Vertical install only         |
| `managed/manifests/upgrade-history/<id>-<rid>.json` | Upgrade record (FLAT, one per upgrade) | Vertical upgrade only         |
| `managed/<package-id>/`                        | Physical installed snapshot                | Vertical install/upgrade only |
| `managed/_stage_<id>_<pid>_<ts>_upgrade/`      | **Scratch** — never authority               | Vertical upgrader only, temp  |
| `managed/_prev_<id>_<pid>_<ts>`                | **Backup** — never authority                | Vertical upgrader only, temp  |

Stage and backup directories are **never** authoritative. The W18 gate [A] and
[B] assert this on disk. The upgrader (W17) `rename`s the staged dir to the
final dir atomically; backup dir is `rm`'d on success. On failure, the upgrader
`rm`s the stage and **leaves** the previous install untouched — failure is
non-destructive and the previous version remains authoritative.

## 5. The runtime surface (W12)

| Path                                   | Authority                                        |
| -------------------------------------- | ------------------------------------------------ |
| `runtime/builds/<fs_key>.json`         | Build record (rehash-able, content-addressed)    |
| `runtime/manifests/<fs_key>.json`      | Build manifest (rehash-equal to `build_ref`)     |
| `runtime/materialized/<fs_key>/`       | Materialized working tree (derived, ephemeral)   |
| `runtime/workspaces/`                  | Active session workspaces (ephemeral)            |
| `runtime/sessions/`                    | Active run/session ids (ephemeral)               |
| `runtime/failed/`                      | Quarantined failed materializations (audit only) |

Materialized trees are **derived**, never authoritative. A re-materialization
with the same resolution and same effective context **must** produce the same
`build_ref` (W18 gate [J] / W12 determinism).

## 6. Identity (W3 §2 / W4 / W17)

| Primitive                  | Form                       | Source / Algorithm                          |
| -------------------------- | -------------------------- | ------------------------------------------- |
| `client-identity.slug`     | `kebab-case`               | `deriveStableClientSlug({name, brand})`     |
| `contentAddress(content)`  | `sha256:<64hex>`           | SHA-256 over UTF-8 bytes                    |
| `ephemeralId()`            | UUID v4                    | `crypto.randomUUID()` (global or node)      |
| `packageId`                | dot-separated id           | Authoritative, in manifest                  |
| `packageVersion`           | semver                     | Authoritative, in manifest                  |
| `package-content-identity` | `sha256:<64hex>`           | `contentAddress(package bytes)`             |
| `installRecordId`          | `sha256(packageId|toVersion)` | Deterministic over install target         |
| `upgradeRecordId`          | `sha256(packageId|from|to)` | Deterministic over upgrade delta           |

The `slug` is **never** a random UUID. It is derived from real wizard answers
(name, brand). The upgrader record id is **deterministic** over the same
`(packageId, from, to)` triple — the W18 gate [H] asserts this. Re-installing
the same package version produces the same install record id.

## 7. The governance state machine (W10)

```
Candidate ──(propose)──► Decision ──(decide)──► Approval ──(approve)──► Promoted
   ▲                       │                      │                       │
   │                       │ (reject)             │ (revoke)              │ (superseded)
   └───────────────────────┴──────────────────────┴───────────────────────┘
   (state == 'draft' or 'archived' / CLOSED set: {draft, proposed, approved, archived})
```

`file existence != authority`. The authority is the governance record's
`state` field, not the file on disk. A `promoted` record is the only thing
that satisfies a `context_requirement` with `required_state: 'approved'`. The
record id is its `sha256(build_ref|context_ref|effective_at)` form per W10.

## 8. The resolver (W11)

The resolver is **pure generic Core**. The product-side entry is
`platform-core/public/interfaces/resolver.js` (the only public entry; W18 gate
[G] asserts no other entry points exist). The product coordinator at
`src/resolution/coordinator.js` only:

1. loads installed state from the client workspace;
2. builds a `ResolverRequest` from the user's request;
3. delegates to the Core `resolve()`;
4. returns the Core result unchanged plus a `diagnostics` envelope.

The Core result has exactly these top-level fields:

```
status: 'ok' | 'blocked' | 'missing'
build_ref: string | null        # null unless status === 'ok'
resolved_artifacts: ArtifactRef[]
unmet_requirements: ContextRequirement[]
unresolved_artifacts: ArtifactRef[]
conflicts: ConflictReport[]
failure_code: string | null     # present only on status in {'blocked', 'missing'}
```

The `build_ref` is the **content-identity** of the entire resolution: re-running
the resolver with the same installed state and same request must yield the same
`build_ref` (W18 gate [J] / W11 determinism).

## 9. The materializer (W12)

The materializer is **derived, non-authoritative, deterministic, ephemeral**:

- **derived**: its inputs are the resolution + a request envelope; the
  materialized tree is fully reconstructable.
- **non-authoritative**: the resolver's `build_ref` and the build record
  are authoritative; the materialized tree is a working copy.
- **deterministic**: same inputs ⇒ same `build_ref`, same `fs_key`, same
  materialized file bytes.
- **ephemeral**: materialized trees live in `runtime/materialized/<fs_key>/`
  and may be wiped; they have no `instance state` semantics.

The materializer is the **only** writer of `runtime/builds/`, `runtime/manifests/`,
and `runtime/materialized/`. The W18 gate [E] asserts that the runtime build
record's `build_ref` is content-equal to a rehash of the persisted build
bytes, and that the manifest re-derives the same `build_ref`.

## 10. The managed install / upgrade contract (W13 / W17)

### 10.1 Install

- **Idempotent**: re-installing the same `(packageId, packageVersion)` is a
  no-op (W13 §11). The install record id is
  `sha256(packageId|toVersion)` so re-install produces the same record and
  the same file is rewritten byte-equal.
- **Version-pinned**: a package is installed as one specific version. The
  record is the authority on what is installed.
- **Content-identity**: the install record carries the package's
  `content-identity` (sha256 of the package bytes). Drift between the
  snapshot bytes and the recorded content-identity is a
  `CREATIO_OS_MANAGED_INTEGRITY_DRIFT` failure (W13 §8).
- **Physical snapshot**: the package bytes are written to
  `managed/<packageId>/` at install time. The bytes are the authority; the
  registry is a view of the bytes.

### 10.2 Upgrade

- **Explicit only**: no auto-upgrade. The upgrader is the only function that
  mutates the installed snapshot, and it is only called by operator intent
  (W18 gate [F] asserts no other call site exists).
- **11-step stage-validate-apply-rollback flow**:
  1. read current state; 2. read target manifest; 3. preconditions; 4. dry-run
  against current state; 5. allocate stage dir; 6. allocate backup dir; 7.
  write to stage; 8. validate staged snapshot; 9. on success: atomic rename
  stage → final, write upgrade record, remove backup; 10. on failure: remove
  stage, leave backup until operator decides, return failure; 11. on success:
  no `_stage_*` or `_prev_*` residue on disk.
- **15-code closed error set**: every upgrader failure returns one of
  `UPG_*` codes; no silent failures, no swallowed exceptions.
- **Deterministic upgrade record id**: `sha256(packageId|from|to)`. Two
  upgrade attempts with the same `(from, to)` produce the same `record_id`
  and the same record file path (W18 gate [H]).
- **Failure-safe**: on any failure, the previous install remains
  authoritative. No upgrade can destroy a working install.

## 11. The contract layer (W4)

The substrate's public contract surface is `platform-core/public/`:

- `contracts/`: validate-only schemas (manifest, governance, evidence,
  resolver request, resolver result, materializer options).
- `interfaces/`: the one-entry-per-concern public surface (resolver,
  governance, evidence, identity, materializer).
- `types/`: structural types (no behavior).

Any new vertical or client integration **must** consume from
`platform-core/public/`. Imports from `platform-core/internal/` are an
architecture-boundary violation (W6 lock).

## 12. The vertical / studio model (W6 / W7)

- A **Vertical** owns a domain (capability + content shape + state machine +
  workflow + bindings + registries). It is a package, not a runtime. The
  vertical is shipped as a directory under `verticals/<id>/` carrying
  `manifest.creatio-vertical.json` and the canonical source files.
- A **Studio** is the project-side host that consumes verticals: it owns the
  agents, skills, tools, workflows, and registries that bind vertical
  capabilities to client context. The studio is **not** a creator of vertical
  content; it is the *user* of vertical capabilities and the *owner* of how
  those capabilities bind to a specific client instance.
- The binding is a **content-piece** style (or whatever the vertical defines
  in `extension_surface.bindings`). A binding has: `agent_id`, `skill_id`,
  `state_machine_ref`, `write_location`, `output_artifact`, `contract_ref`.
  The studio carries the **registry of which binding applies to which agent
  capability**, not the vertical's own content.
- The vertical surface is **vendor-agnostic**: it does not name
  implementation, technology, runtime, or any client. The studio surface is
  **client-agnostic**: it does not carry any client's data.

## 13. The evidence discipline (W9)

- Intake is **idempotent**: ingesting the same source twice produces one
  observation record (the second is a no-op, not a duplicate).
- Intake is **immutable**: an observation record, once written, is not
  mutated. Corrections are a new observation, not an edit.
- Observations are **reference-in-place**: they live next to the source they
  observe; they are not copied into a central store.
- Evidence refs in governance records **must** be one of:
  `source_record | observation | interpretation | annotation`, with a
  non-empty `id` (W10 contract).

## 14. The migration / upgrade boundary

- **Substrate migrations** (W3, W4, …, W18) move the **shape** of the
  client instance surface. They are versioned and gated.
- **Vertical migrations** are out of scope for Foundation. A vertical is
  authoritative in its own domain; the substrate does not dictate vertical
  schema evolution. The substrate's only contract on a vertical is "ship a
  valid `manifest.creatio-vertical.json` and respect the public contract
  layer".
- **Client migrations** are the client's responsibility. The substrate
  enforces a **non-destructive** contract on the client: a fresh install
  produces a valid empty workspace; re-running init on a legacy workspace
  short-circuits; an upgrader only acts on packages it is told to upgrade.

## 15. The OpenSquad / external adapter boundary (W8)

- OpenSquad is an **external** adapter. The substrate talks to OpenSquad
  through a **vendor-agnostic** interface; the OpenSquad implementation
  lives in `src/adapters/opensquad/` and is the **only** place OpenSquad is
  named.
- A local FS adapter is the **default** adapter. Substrate does not assume
  OpenSquad is present.
- The vendored OpenSquad skill tree at `resources/skills/` is **read-only**
  to the substrate. It is shipped as-is. Substrate never edits it.

## 16. The version model

- Substrate version: `creatio-os` in `package.json` (W2).
- Contract version: per-contract `schema_version` (W4).
- Foundation version: this document (`CREATIO_OS_FOUNDATION_V1.md`) is
  `V1`. Frozen at W18.
- Vertical version: `vertical_version` in `manifest.creatio-vertical.json`.
  (W6)
- Package version: `package_version` in the vertical's package manifest
  (W13).
- Build version: `build_ref` (content-addressed, derived; W11/W12).
- Lifecycle states: closed set `{draft, proposed, approved, archived}`
  (W10). There is no "deprecated" state — supersession is a new record that
  points at the superseded record.

## 17. The "no real client" discipline

The Foundation is exercised only against:

- **synthetic temp instances** created by the W18 test suite (and
  characterization tests across the prior waves);
- **template-only** content carried in `src/templates/` (placeholders,
  headings, no real data).

The Foundation does **not** carry any real client's identity, brand, audience,
strategy, campaign, copy, asset, or any other domain content. The W18 gate
[U] (W6) and the W18 gate are asserted on this discipline.

## 18. The closing conditions for V1

The Foundation is **closed at V1** when:

- all W0–W18 gates are green (npm test 834/834, run_w1 34/34, run_all
  13/13, 0 pycache);
- the W18 final report is committed alongside the W18 regression test;
- this contract document is committed;
- no W19 wave is in flight;
- no real client content exists anywhere in the tree.

All five conditions hold at W18 close. **Foundation V1 = CLOSED.**

## 19. The post-Foundation rule

Any post-Foundation work (W19+) **must**:

1. consult this contract first;
2. declare which ownership zone it touches (substrate / vertical / client);
3. not silently redesign anything in §2–§17; if a redesign is genuinely
   needed, it is a new Foundation major (V2) and requires a new W0-equivalent;
4. preserve the non-destructive and idempotency invariants in §10 and §13;
5. preserve the "no real client" discipline in §17.

The Foundation is the floor. It is not the ceiling.
