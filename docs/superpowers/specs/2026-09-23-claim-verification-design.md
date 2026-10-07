# Claim Verification — pre-checkpoint claim ledger for every Studio deliverable (Design Spec)

Date: 2026-09-23. Status: approved in chat by the operator, section by section. Backlog item 2 of
`docs/superpowers/backlog.md` (digital-marketing-pro gap analysis), first of two follow-ups; the second
(Stone-vs-Opinion intake + Two-Views) gets its own spec.

## 1. Problem

`evidence-before-assertion` (0.4.0) requires every market figure, trend, audience behavior and channel
metric to carry a source, and adds a semantic layer for generalizations. Today that rule is applied only
as reading judgment, and only by `quality-review`, which runs on campaign **pieces**. Analytical
deliverables (`competitive-brief`, `performance-report`, `brand-audit-report`, strategy documents) reach
their human checkpoint without any claim-by-claim check. Nothing inventories the claims, so a number
without a source can pass unnoticed. Market benchmarks (CPM, sector averages, tool prices) have no
dated home, so nothing stops a stale figure.

digital-marketing-pro solves the same problem with a deterministic claim extractor
(`scripts/claim-verifier.py`), a `/check` pre-publish gate and a dated benchmark book
(`benchmark_book.py`: <60 days fresh, 60–119 aging, ≥120 build fails). This spec adapts that discipline
to the Studio.

## 2. User decisions (binding)

1. Scope: **every Studio deliverable**, before its human checkpoint.
2. Benchmarks: **per-client register with dates**; age rule <60 days fresh, 60–119 warning, ≥120 blocks.
3. On failure: **block**. A claim is fixed, sourced, or rewritten as a declared assumption; it is never
   silently deleted. An aging benchmark warns but does not block.
4. Approach **B**: Studio methodology **plus** a deterministic extractor in code.
5. Invocation: a **CLI subcommand** the agent runs.

## 3. Constraints discovered

- Studio carries methodology only; there is no executable code under `studio/`.
- Precedent for executable gates behind declarative Studio standards: `studio/standards/fast3-creative-quality.md`
  ↔ `src/product-operations/fast3-gate.js`, tested in `tests/studio/fast3-creative-quality.test.js`.
  The claim gate follows it. `platform-core/` is generic and does not change.
- The FAST gates are library-only; `bin/creatio-os.js` exposes only `init` and `loop` (commander).
- Existing citation forms: corpus `source_id` (`src-NNN`) in `competitive-brief`; `brief:<id>` per
  `evidence-before-assertion`; performance provenance `tool_id` + `pulled_at` + window in table columns
  or a `> Fonte:` line; context-document paths (`brand/…`, `strategy/…`, `analytics/…`, `channels/…`,
  `design-system/…`).
- `tests/studio/architecture.test.js` bans `state: approved` in Studio templates, and Studio `.md` files
  must not contain `adapters/`, `clients/` or `/.claude/` tokens.
- New Studio files must be listed in `studio/MANIFEST.yaml` capability families.
- `competitive-evidence-discipline` §2 rejects third-party tool estimates; the register keeps that ban.

## 4. Architecture and boundaries

```
deliverable.md ──► creatio-os claims check ──► <deliverable>.claims.md (draft)
                     │  extracts candidates             │
benchmarks.yaml ────►│  applies mechanical rules        ▼
corpus.md ──────────►└► exit 0 / 1 / 2       quality-reviewer adds the semantic
                                             judgment per line
                                                      │
                                                      ▼
                               clean ledger (proposed) → human checkpoint
```

- **Code guarantees recall** (no claim escapes). **The agent judges sufficiency.** Neither approves; the
  human checkpoint does.
- The gate is a pure function: no disk access, no knowledge of which Skill produced the text.
- The CLI reads files, calls the gate, writes the ledger and sets the exit code. No semantic judgment.
- Studio imports no code; the Skill only names the command the agent runs.
- The CLI never edits the deliverable.

## 5. Components

### 5.1 Files

| Action | Path |
|---|---|
| Create | `studio/methods/claim-verification-discipline.md` |
| Create | `studio/skills/claim-verification/SKILL.md` |
| Create | `studio/templates/claim-ledger.template.md` |
| Create | `studio/templates/benchmark-register.template.md` |
| Create | `src/product-operations/claim-verification-gate.js` |
| Create | `src/commands/claims.js` |
| Modify | `bin/creatio-os.js` (register `claims check`) |
| Modify | `studio/standards/evidence-before-assertion.md` → `0.5.0-experimental` |
| Modify | `studio/skills/quality-review/SKILL.md` → `0.3.0-experimental` |
| Modify | `studio/agents/quality-reviewer.agent.yaml` (`invokes_skills` += `claim-verification`) |
| Modify | `studio/MANIFEST.yaml` (skill, method, two templates) |
| Modify | `docs/superpowers/backlog.md` (item 2 status line) |
| Create | `tests/studio/claim-verification-gate.test.js` |
| Create | `tests/studio/claims-cli.test.js` |
| Create | `tests/studio/claim-verification.test.js` |
| Create | `tests/fixtures/claims/*` |

### 5.2 Unit of analysis

A prose sentence or a markdown table row. Each unit that fires at least one detector becomes **one**
claim, id `clm-NNN` (zero-padded, document order). The claim records the set of kinds that fired.

Skipped: YAML frontmatter, fenced code blocks, inline code spans, URLs, headings, `> Fonte:` lines,
identifiers (`src-NNN`, `gap-N`, `bench:<id>`, `brief:<id>`, `clm-NNN`), text inside double quotes, and
units labeled as example (`Exemplo:` / `(exemplo)`).

### 5.3 Detectors (pt-BR only in v1)

| Kind | Fires on | Does not fire on |
|---|---|---|
| `number` | percent `\d+([.,]\d+)?\s?%(?!\w)`; currency (`R$`, `US$`, `€`, `$`); multiplier (`3x`, `3 vezes`); magnitude (`mil`, `mi`, `bi`, `k`); any other numeral in prose | ISO dates, `dd/mm/aaaa`, a bare year 1900–2099, list markers, version strings (`v1.2`, `0.5.0`) |
| `comparison` | `mais que`, `mais do que`, `menos que`, `menos do que`, `maior`, `menor`, `líder`, `o melhor`, `a melhor`, `o primeiro`, `a primeira`, `único`, `única`, `supera`, `à frente de`, `vs`, `versus` | — |
| `generalization` | `todo`, `toda`, `todos`, `todas`, `todo mundo`, `sempre`, `nunca`, `normalmente`, `frequentemente`, `em geral`, `cada ciclo`, `todo mês`, `toda semana`, `tende a`, `costuma`, `o público`, `os leitores`, `resultado previsível`, `consequência natural` | — |

The bare-numeral rule is deliberately broad (recall over precision): counts such as "3 pilares" fire
and are resolved by the agent as `not_a_claim` with a reason, visible to the human.

Matching is case-insensitive and on word boundaries. The term lists are exported constants of the gate
(`COMPARISON_TERMS`, `GENERALIZATION_TERMS`) and are reproduced verbatim in the Method; a contract test
asserts the two lists are equal.

The percent pattern encodes the digital-marketing-pro v3.31.1 regression: `98% dos clientes` must match
(the `%\b` bug missed it).

### 5.4 Citation forms recognized

In the same unit:
- corpus id `src-\d{3,}`;
- `brief:<id>`;
- `bench:<benchmark_id>`;
- context-document path starting with `brand/`, `strategy/`, `analytics/`, `channels/` or `design-system/`;
- in a table row, a column whose header contains `Fonte`, `tool_id` or `pulled_at` with a non-empty cell.

In the same section (between two headings): a `> Fonte:` line naming a `tool_id` and a `pulled_at`,
which covers `number` claims of that section.

Assumption: the unit lies under a heading containing `Suposições`, or carries the label `(suposição)`.

### 5.5 Mechanical verdicts (code)

| Verdict | Condition | Blocks |
|---|---|---|
| `CITED` | a recognized citation covers the unit | no |
| `ASSUMPTION_DECLARED` | assumption section or label | no |
| `UNSUPPORTED` | neither of the above | **yes** |
| `SOURCE_UNKNOWN` | a cited `src-NNN` is absent from `--corpus`, or a cited `bench:` id is absent from `--benchmarks` | **yes** |
| `BENCHMARK_UNAPPROVED` | a `bench:` citation while the register's `state` is not `approved` | **yes** |
| `BENCHMARK_FRESH` | `as-of` − `as_of` < 60 days | no |
| `BENCHMARK_AGING` | 60–119 days | no (warning) |
| `BENCHMARK_STALE` | ≥ 120 days | **yes** |

Precedence when several apply to one unit: `SOURCE_UNKNOWN` > `BENCHMARK_UNAPPROVED` >
`BENCHMARK_STALE` > `UNSUPPORTED` > `BENCHMARK_AGING` > `BENCHMARK_FRESH` > `ASSUMPTION_DECLARED` >
`CITED`. The ledger records the winning verdict and lists the others in the note.

Without `--corpus` / `--benchmarks`, cited ids stay `CITED` with note `unresolved: no corpus` /
`unresolved: no register`.

### 5.6 Agent judgment (per line, after the code)

- `supported` — the citation sustains the claim type.
- `insufficient` — a citation exists but does not suffice (e.g. a generalization backed by one excerpt;
  a `client-supplied` item used above `INDICATES`). **Blocks** (`CLAIM_JUDGMENT_INSUFFICIENT`).
- `not_a_claim` — a detector false positive; requires a written reason; listed in its own ledger section
  for the human.

`not_a_claim` is the only way to neutralize a mechanical verdict without editing the text. A true
`UNSUPPORTED` is resolved only by adding a source, rewriting, or moving the claim to assumptions, then
re-running the CLI.

### 5.7 CLI

```
creatio-os claims check <deliverable.md> [--benchmarks <yaml>] [--corpus <md>] [--as-of <ISO date>] [--out <path>]
```

- `--as-of` defaults to today (UTC date); `--out` defaults to `<deliverable>.claims.md` next to it.
- Exit `0`: nothing blocks. Exit `1`: at least one blocking verdict or judgment. Exit `2`: usage or I/O
  error (missing file, unparsable YAML, invalid date); no ledger written.
- On re-run, when `--out` exists, agent judgments (`judgment` + note) are carried over for claims whose
  normalized unit text (whitespace-collapsed, lowercased) is identical; changed claims come back without
  judgment.
- Prints a one-line summary: `claims=<n> blocking=<n> warnings=<n> not_a_claim=<n>`.

### 5.8 Gate API (`src/product-operations/claim-verification-gate.js`)

```js
export const CLAIM_VERDICTS;            // frozen map of the §5.5 verdicts
export const CLAIM_BLOCKING_CODES;      // frozen map of the §5.10 codes
export const COMPARISON_TERMS;          // frozen array, §5.3
export const GENERALIZATION_TERMS;      // frozen array, §5.3
export const BENCHMARK_AGE_DAYS = Object.freeze({ aging: 60, stale: 120 });

export function extractClaims(markdown);                 // → [{ id, text, kinds[], section, citations[], assumption }]
export function verifyClaims(claims, { corpusIds, register, asOf }); // → claims with { verdict, others[], note }
export function mergeJudgments(claims, previousLedgerClaims);        // carries over judgment by normalized text
export function summarize(claims);                       // → { claims, blocking, warnings, not_a_claim }
export function renderLedger(claims, meta);              // → ledger markdown string (§5.9)
export function parseLedger(markdown);                   // → { meta, claims } for re-runs
export function sha256(text);
```

`corpusIds` is a `Set` of `source_id`s (or `null`); `register` is the parsed register (or `null`);
`asOf` is an ISO date string. All functions are pure except `sha256` (deterministic).

### 5.9 Templates

**`benchmark-register.template.md`** (a YAML document shown in a fenced block; the Vertical binds the
concrete path, suggested `analytics/benchmarks.yaml`):

```yaml
state: draft                 # draft | approved — context-grounded
approved_by: null
benchmarks:
  - benchmark_id: "<kebab-case>"
    metric: "<métrica>"
    value: <número>
    unit: "<unidade ou moeda>"
    scope: "<plataforma · região · setor>"
    source_name: "<publicação>"
    source_url: "<URL>"
    origin: public           # public | client-supplied
    as_of: "<ISO date do dado>"
    recorded_at: "<ISO date>"
    recorded_by: manual      # manual | tool:<tool_id>
```

Rules stated in the template: refreshing a stale benchmark means a new source and a new `as_of`;
changing only the date is forbidden; third-party tool estimates are not accepted.

**`claim-ledger.template.md`**:

```yaml
state: draft                 # draft | proposed
deliverable_ref: "<caminho>"
deliverable_sha256: "<hash>"
as_of: "<ISO date>"
benchmarks_ref: null
corpus_ref: null
generated_by: "creatio-os claims check"
summary: { claims: 0, blocking: 0, warnings: 0, not_a_claim: 0 }
```

Body sections, in order: `## Bloqueios`, `## Avisos`, `## Afirmações` (table
`| id | trecho | tipos | citação | veredito | julgamento | nota |`, excerpt ≤ 200 chars), `## Descartadas como not_a_claim`.

### 5.10 Skill `claim-verification`

Frontmatter: `id: claim-verification`, `realizes_capability: claim-verification`,
`applies_to_method: claim-verification-discipline`, `version: "0.1.0-experimental"`,
`applies_to_agents: [quality-reviewer]`, `enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]`,
`deliverable_kind: claim-ledger`, `deliverable_template: studio/templates/claim-ledger.template.md`,
`input_kind: studio-deliverable`, `source: "studio:skills/claim-verification"`, no `tool_capabilities`.

Flow:
1. Run `creatio-os claims check` with the register and corpus the deliverable used.
2. Exit `2` → stop with `CLAIM_CHECK_ERROR`.
3. Judge every line: `supported` / `insufficient` / `not_a_claim` (reason required).
4. Any block → return to the producing agent with the `clm-NNN` list and reasons. The reviewer never
   edits the deliverable. The producer fixes; the check re-runs.
5. Clean ledger → set ledger `state: proposed`, attach it to the checkpoint. The human approves.

Blocking codes: `CLAIM_UNSUPPORTED`, `CLAIM_SOURCE_UNKNOWN`, `BENCHMARK_STALE`, `BENCHMARK_UNAPPROVED`,
`CLAIM_JUDGMENT_INSUFFICIENT`, `CLAIM_LEDGER_STALE` (ledger `deliverable_sha256` ≠ current text),
`CLAIM_CHECK_ERROR`.

### 5.11 Method `claim-verification-discipline`

Frontmatter: `id`, `version: "0.1.0-experimental"`, `scope: studio-method`,
`applies_to_skills: [claim-verification, quality-review]`, `applies_to_agents: [quality-reviewer]`,
`enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]`.
Sections: purpose; what a verifiable claim is (§5.2–5.3, term lists verbatim); citation forms (§5.4);
verdicts and precedence (§5.5); benchmark register and age rule; agent judgment (§5.6); what the check
never does (edit the deliverable, approve, delete a claim silently, accept tool estimates).

### 5.12 Standards and existing Skills

- `evidence-before-assertion` → `0.5.0-experimental`, changelog entry citing this spec:
  - new semantic-table row: market benchmark → `bench:<id>` of an approved register with age < 120 days,
    per `studio/methods/claim-verification-discipline.md`;
  - new rule: every Studio deliverable reaches its human checkpoint with a claim ledger in
    `state: proposed` whose `deliverable_sha256` matches the delivered text.
  This rule is what extends the check to all Skills without editing each one.
- `quality-review` → `0.3.0-experimental`: step 3 invokes `claim-verification` per piece instead of
  restating the textual criterion; the semantic table stays as the judgment reference.
- `quality-reviewer.agent.yaml`: `invokes_skills: [quality-review, claim-verification]`.

## 6. Data flow

Producer writes deliverable (draft) → quality-reviewer runs CLI → ledger draft → judgment →
blocked: back to producer → re-run (judgments carried over by text) → clean: ledger proposed →
human checkpoint approves deliverable + ledger.

## 7. Error handling summary

| Situation | Result |
|---|---|
| Deliverable file missing / unreadable | exit 2, `CLAIM_CHECK_ERROR` |
| Register or corpus unparsable | exit 2 |
| Invalid `--as-of` | exit 2 |
| Register entry without `as_of` | that entry treated as unknown → `SOURCE_UNKNOWN` |
| Previous ledger unparsable on re-run | overwritten, no judgments carried, note in summary line |

## 8. Testing

- `tests/studio/claim-verification-gate.test.js` (unit, pure gate): percent followed by space
  (DMP regression); dates, years, list markers, versions, code, frontmatter, quotes and ids excluded;
  each citation form; `> Fonte:` section coverage; assumption heading and label; age boundaries
  59/60/119/120; unknown `src-`/`bench:` ids; unapproved register; verdict precedence; `sha256`
  stability; judgment carry-over by normalized text; `renderLedger` → `parseLedger` round trip.
- `tests/studio/claims-cli.test.js`: spawns `bin/creatio-os.js claims check` on fixtures in
  `tests/fixtures/claims/`; asserts exit 0/1/2, ledger path and frontmatter, summary line.
- `tests/studio/claim-verification.test.js` (contract, single-line regexes): Skill and Method
  frontmatter; Method term lists equal the gate constants; standard 0.5.0 row and rule; template fields
  and `state: draft`; MANIFEST registration; agent `invokes_skills`; no banned tokens.

## 9. Execution

Branch `feat/claim-verification` from `main` (worktree `.worktrees/claim-verification`). Subagent-driven
via writing-plans. No AI-LOOP/Codex.

## 10. Out of scope (follow-up specs)

- English term lists.
- Automatic rewriting of the deliverable.
- Wiring into a Vertical state machine or `validate_package`.
- The concrete register path (Vertical binding).
- Stone-vs-Opinion intake + Two-Views (next spec from the same gap analysis).

## 11. Rejected alternatives

- **Methodology only (A):** no recall guarantee; claims slip through reading judgment.
- **Per-Skill steps (C):** 13 copies of the rule that diverge.
- **Library-only gate (FAST style):** the agent could not run it during a Skill.
- **Standalone `scripts/` file:** not distributed with the package.
- **Gate in `platform-core/`:** Core is generic and must not know Studio citation forms.
