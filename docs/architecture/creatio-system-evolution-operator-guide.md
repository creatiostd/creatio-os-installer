# System Evolution V1 — Operator Guide

These commands belong to creatio-os-installer. Studio specialist instructions
are distributed through its versioned managed Studio package. Client facts,
approval records and operating permissions remain instance-owned.

## Source inspection

From the installer checkout:

```sh
node bin/creatio-os.js agents inventory --mode source --root .
node bin/creatio-os.js agents plan --mode source --root . --input examples/agent-operations/work-plan.json
node bin/creatio-os.js agents evaluate --input examples/agent-operations/trials.json
node bin/creatio-os.js agents economics --input examples/agent-operations/economics.json
```

The examples are synthetic inputs, not business records or a measured
improvement. The trial example deliberately lacks pricing evidence: comparison
must remain inconclusive. Replace examples with evidence from the selected Work.

## Existing installation

Use the updated CLI from the installer source (or reinstall/link that CLI using
the existing local installation process). In the client project:

```sh
creatio-os agents inventory
creatio-os agents preflight
creatio-os update
creatio-os update --apply
creatio-os agents inventory
```

`update` previews the existing managed Studio lifecycle. `--apply` explicitly
applies the versioned update with its integrity and recovery checks. This
development program tests the lifecycle in disposable directories; it does not
upgrade an actual customer installation automatically. A new installation uses
the normal `creatio-os init` command.

Source mode requires the source registries. Instance mode reads only the selected
managed snapshot and validates its integrity. Core definitions outside that
snapshot are reported as unavailable there; they are never borrowed from source.

## Interpreting inventory

- `absent`: the declared physical definition is unavailable in this scope.
- `declared`: the definition is a foundation identity without verified execution.
- `incomplete`: definition exists, but required capability/skill checks failed.
- `instruction-ready`: declared instructions and dependencies can be loaded.
- `evaluation: unverified`: this inventory does not authenticate professional
  calibration. Existing service-level evaluation records retain their own scope.

Inventory does not activate providers, connectors or agents. Existing core and
Studio role identities are namespaced to expose overlap without conflating them.

## Planning and execution

The plan input names the client, Work, objective, limits and tasks. Every task
needs required capabilities, acceptance criteria, context references, writes,
kind and dependencies. Assurance tasks also name the tasks they review.

The planner chooses only instruction-ready roles, uses a deterministic greedy
capability cover and serializes overlapping write paths. It does not promise
globally minimum cost. Context bytes are declarations used for planning; actual
context must still be resolved by the canonical Context/Memory binding before
execution. The generated delegation packet states this pending requirement.

Execute each packet in the existing native agent surface using its registered
Studio skill and the selected Work. Autonomous/runtime operations still pass
readiness, authorization, explicit routing/binding and admission-composer.
The plan is not an alternative execution API or a production authorization.

## Connector preflight

`agents preflight --connector request.json` accepts an explicit local-fs request:

```json
{"id":"local-fs","client_id":"example-client","work_id":"example-work","root":"/absolute/selected/root","paths":["evidence.md"]}
```

The instance identity and Work must match. Root inspection reuses the existing
inspector and yields content-review readiness only. The production execution
path remains pilot-only until its separate implementation and scoped decision.

## Delivery verification

```sh
creatio-os agents delivery --root /absolute/artifact/root --input delivery.json
```

```json
{
  "client_id":"example-client","work_id":"example-work",
  "required_paths":["report.md"],
  "artifacts":[{"path":"report.md"}],
  "checks":[{"id":"scope-and-quality","status":"pending"}]
}
```

A passed check needs `evidence_path` inside the selected root. An optional
artifact `fingerprint` detects changed content. The verifier checks file
existence, hashes, byte limits and JSON syntax. It verifies the presence of
review evidence, not its semantic truth. Visual, document and interactive
deliverables need explicit render/usability checks by the relevant tools and
reviewer. Human acceptance/publication remains pending.

## Evaluation

Use identical case sets, versions, rubrics, conditions and environments for
baseline/candidate trials. Each trial requires `case_version`, `rubric_version`
and `conditions_ref` in addition to `case_id` and `environment`. Record
acceptance evidence, elapsed time, tokens, revision count and monetary evidence.
Unknown metrics are null; unknown acceptance also leaves acceptance rate and
cost per accepted delivery null. Different currencies or cohort signatures are not comparable;
quality regression is exposed even when time or cost improves. Results are
descriptive, not statistical or causal proof.

Economics requires actual hours, costs and evidence. Overhead must exclude labor
already counted in hourly cost; all values share a period and currency. Tax and
margin fractions are supplied by the operator. The formula is
`minimum price = total cost / (1 - tax fraction - target margin)`.
The resulting price is a draft scenario, never a client commitment.

## Exit status

- 0: report generated, or checks verified for review.
- 1: malformed input or command failure.
- 2: blocked preflight, failed/pending delivery checks or observed quality regression.

Reports go to stdout as JSON; errors go to stderr. Commands do not persist
results automatically. Save evidence deliberately in the selected Work.

## Applied upgrade with incomplete history

`creatio-os update --apply` can apply the Studio package successfully but fail
to write its upgrade-history record. It now prints
`UPGRADE_HISTORY_WRITE_FAILED` on stderr and reports an applied update with
warnings. Exit status remains 0 because the package and install record were
applied; this is not an audit-completeness or production-approval signal.

Preserve the output, current install record, previous snapshot and client
content. Inspect the history destination and the filesystem failure before
planning a separately reviewed reconciliation. Do not repeat `update --apply`
to recreate history, and do not restore the previous snapshot over the project.
The API returns `historyFile: null` plus structured `warnings`; a normal
successful upgrade returns `warnings: []`.

These warnings describe the current invocation. They do not persist an audit
health state or repair historical records; a subsequent no-op is not proof
that a previous audit gap has been resolved.

If a later workspace-index refresh fails, the command exits 1 for that separate
failure while still reporting the applied Studio and any audit warning. The API
keeps the filesystem error and adds `partialUpdate` with `studioApplied`,
`failedAction`, the committed `result` and `warnings`. Preserve that evidence;
the nonzero exit does not mean the earlier Studio upgrade was rolled back.
