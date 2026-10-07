# Stone-vs-Opinion intake + Two-Views — client input discipline for strategic Skills (Design Spec)

Date: 2026-09-23. Status: approved in chat by the operator, section by section. Backlog item 2 of
`docs/superpowers/backlog.md` (digital-marketing-pro gap analysis), second of two follow-ups; the first
(claim verification) is `docs/superpowers/specs/2026-09-23-claim-verification-design.md`.

## 1. Problem

`brand-strategy-formulation` §2 treats the operator's strategic inputs (briefing, business decisions
already taken, declared constraints) as "evidência de origem `WORK`/`CALLER`". The
`strategic-brand-development` Method §2 does the same: its Evidence row includes "explicit
operator/Work input". A client belief ("nosso público é premium") therefore enters a strategic proposal
with the same weight as an approved document or a sourced figure. `content-strategy-formulation` has
the same exposure when a client briefs a period.

There is also no record of how client validation changed a proposal. Once the client reviews a draft,
the unbiased first reading is overwritten and nobody can see which changes came from evidence and which
came from preference.

digital-marketing-pro handles this with Stone-vs-Opinion tagging (what the client knows vs what the
client believes), Two-Views (v1 unbiased reading kept beside the client-validated v2) and a Decision
Matrix per divergence. This spec adapts that discipline to the Studio.

## 2. User decisions (binding)

1. Scope: the **strategic Skills that exist today**: `brand-strategy-formulation` and
   `content-strategy-formulation`. `campaign-concept-development` has no Studio Skill yet (it is only
   `maturity: declared` in the agency registries); it adopts the Method when its Skill is created.
2. Approach **A**: a new Method + a register template + Two-Views on the proposal. **No code**, no CLI.
   An executable gate (`intake check`) is deferred to the backlog.
3. **Three** input classes, not two: `stone`, `opinion`, `diretriz`.
4. Matrix rule: a divergence caused **only by opinions** is never suggested as `adotar-v2`.
5. v1 always exists; v2 and the matrix exist **only when client validation happens**.

## 3. Constraints discovered

- The Studio layer is methodology only: Methods, Skills, Standards, Templates, agent yaml and
  `studio/MANIFEST.yaml`. No code under `studio/`.
- The five-category table of `strategic-brand-development` §2 (Evidence, Interpretation, Assumption,
  Strategic decision proposed, Human decision final) already exists; this spec maps the three classes
  onto it rather than adding a parallel taxonomy.
- `human-checkpoint-always`: no artifact moves `draft` → `approved` without explicit human approval
  (`approved_by` / `approved_at`).
- Agent yaml files (`brand-strategist`, `content-strategist`) have no methods field
  (`invokes_skills`, `satisfies_standards` only), so the agents do not change.
- Contract-test conventions: single-line regex phrases; templates contain `state: draft` and never
  `state: approved`; banned tokens `adapters/`, `clients/`, `/.claude/`, `write_location`,
  `output_artifact`, `contract_ref`, `state_machine_ref`; Skill `source` is `"studio:skills/<id>"`;
  version bumps carry a changelog entry, newest first.

## 4. Architecture and boundaries

| Unit | Responsibility |
|---|---|
| Method `client-input-discipline` | The normative rule: three classes, classification rules, Two-Views, limits |
| Template `client-input-register` | The shape of the register: classified inputs, research questions, Two-Views matrix |
| Skill `brand-strategy-formulation` | Classifies client inputs, formulates v1, runs validation mode to produce v2 + matrix |
| Skill `content-strategy-formulation` | Same, applied only to the period briefing |
| Method `strategic-brand-development` | Evidence row now points at stones from the register; directives are constraints |

`claim-verification` is unchanged: it still checks the proposals' claims. The register does not verify
a stone's source on the web.

## 5. Components

### 5.1 Method `studio/methods/client-input-discipline.md` (new, 0.1.0-experimental)

Frontmatter: `id: client-input-discipline`, `version: "0.1.0-experimental"`, `scope: studio-method`,
`applies_to_skills: [brand-strategy-formulation, content-strategy-formulation]`,
`applies_to_agents: [brand-strategist, content-strategist]`. Body in Portuguese.

- **§1 Propósito** — separate what the client *knows* from what the client *believes*, so a belief
  never enters a strategic proposal as evidence.
- **§2 Três classes de input do cliente**

  | Class | Definition | Destination |
  |---|---|---|
  | `stone` | Statement about the world (market, audience, product, results) with a checkable source: document, data with origin, public fact | **Evidence**, citing the source |
  | `opinion` | Statement about the world without a checkable source | Never evidence; becomes an **Assumption** or a **research question** |
  | `diretriz` | Decision or constraint the client has already taken (budget, scope, excluded segments, mandatory deadlines) | **Binding constraint** on the proposal; not evidence, not questioned |

- **§3 Regras de classificação**
  - A statement about the world without a source is `opinion` by default; it is never promoted to
    `stone` without a source.
  - A `stone` whose source is inaccessible or outdated is downgraded to `opinion`, with the reason
    recorded.
  - A statement mixing fact and belief is split into separate items.
  - An `opinion` the proposal needs becomes an Assumption; a testable `opinion` becomes a research
    question with the source that would settle it.
  - The agent classifies; the operator can correct any classification at the checkpoint.
- **§4 Two-Views**
  - **v1** is always produced, formulated only from stones, directives and public/audit evidence,
    before any opinion is taken into account.
  - **v2** and the matrix exist only when client validation happens. Without validation the register
    declares `validacao_cliente: nao-realizada` and v1 goes to the checkpoint alone.
  - Every divergence between v1 and v2 enters the matrix (template §3).
- **§5 O que o método nunca faz** — never records a human decision (the matrix only suggests); never
  discards an opinion silently (every opinion appears in the register); never verifies a stone's
  source on the web (that is `claim-verification`); never questions a directive.

### 5.2 Template `studio/templates/client-input-register.template.md` (new, 0.1.0-experimental)

Frontmatter of the register:

```yaml
id: client-input-register
state: draft
subject: "<marca ou projeto>"
applies_to: brand-strategy-formulation   # ou content-strategy-formulation
validacao_cliente: pendente              # pendente | realizada | nao-realizada
proposal_v1: "<referência da proposta v1>"
proposal_v2: null
approved_at: null
approved_by: null
source: "studio:skills/<skill que gerou>"
```

- **§1 Inputs classificados** — one row per client statement, fields: `id` (`in-01`…),
  `afirmacao`, `classe` (`stone` | `opinion` | `diretriz`), `fonte` (required for stone, empty
  otherwise), `destino` (`evidencia` | `suposicao` | `pergunta-pesquisa` | `restricao`),
  `motivo_rebaixamento` (when a stone became an opinion), `corrigido_por`.
- **§2 Perguntas de pesquisa** — one row per testable opinion: question, origin `in-NN`, source that
  would settle it.
- **§3 Matriz Two-Views** — filled only after v2, one row per divergence, fields: `id` (`div-01`…),
  `secao`, `v1`, `v2`, `inputs_origem`, `acao_sugerida` (`manter-v1` | `adotar-v2` | `pesquisar` |
  `refazer-secao`), `justificativa`, `decisao_humana`, `decidido_por`, `decidido_em` (the last three
  `null` until the checkpoint).
- **Matrix rules** (stated in the template):
  1. A divergence whose `inputs_origem` are **only opinions** is never suggested as `adotar-v2`; the
     agent suggests `pesquisar` or `manter-v1`. If the human adopts v2 anyway, the opinion is recorded
     as an **accepted Assumption**, never as evidence.
  2. A divergence caused by a **new stone** or a **directive** brought at validation may be suggested
     as `adotar-v2`.
  3. While any row has `decisao_humana: null`, or is decided `pesquisar` or `refazer-secao`, no
     proposal is promoted to `approved`; `pesquisar` / `refazer-secao` open a new cycle.
  4. v1 and v2 without divergences produce an empty matrix with the note "sem divergências"; the
     matrix is never omitted once v2 exists.

Proposals keep their existing format (`brand-strategy-proposal`, `themes.md`), both `state: draft`,
with an added frontmatter field `view: v1 | v2`.

### 5.3 `studio/skills/brand-strategy-formulation/SKILL.md` (0.2.0 → 0.3.0-experimental)

- §2 Inputs: "tratados como evidência de origem `WORK`/`CALLER`" is replaced by classification into
  stone / opinion / diretriz per `client-input-discipline`: only stones are evidence, directives are
  constraints, opinions are never evidence.
- New **step 0** before the current step 1: classify every client input and write the
  `client-input-register` with `state: draft`.
- Step 3: "input explícito do operador" becomes "stone do registro (`in-NN`)".
- Step 4: every opinion the formulation needs enters as an Assumption citing `in-NN`.
- Step 10: the proposal is written with `view: v1`.
- New **step 11, modo validação**: runs only when client feedback on v1 exists. Classify the feedback
  as new `in-NN`, write the proposal `view: v2`, fill register §3 following matrix rules 1–4.
- Quality gates: `human-checkpoint-always` covers promotion with a pending matrix.
- Changelog entry at the top.

### 5.4 `studio/skills/content-strategy-formulation/SKILL.md` (0.3.0 → 0.4.0-experimental)

Approved Context is unchanged (it already passed a human checkpoint). The discipline applies only to
the **period briefing** brought by the client.

- Step 2: the period briefing is classified in the register.
- Step 4: a theme's evidence may cite `in-NN` **only for a stone**; an opinion goes to "Suposições e
  lacunas assumidas".
- Step 6: `themes.md` is written with `view: v1`. New step 7: validation mode, same as brand.
- Changelog entry at the top.

### 5.5 `studio/methods/strategic-brand-development.md` (0.1.0 → 0.2.0-experimental)

- §2 Evidence row: "explicit operator/Work input" becomes "a `stone` from the `client-input-register`".
  A line under the table states that a client `diretriz` is a binding constraint, not evidence, and a
  client `opinion` is never evidence.
- §6: one line pointing at `client-input-discipline`.
- Changelog entry (added to the frontmatter).

### 5.6 `studio/MANIFEST.yaml`

Register `client-input-discipline.md` under methods and `client-input-register.template.md` under
templates.

## 6. Data flow

1. Client inputs arrive → step 0 classifies them → register `draft` (`validacao_cliente: pendente`).
2. The Skill formulates **v1** from stones, directives and approved/public evidence; opinions appear
   only as Assumptions or research questions.
3. Client validates v1 (outside the Skill) → validation mode classifies the feedback, writes **v2**
   and the matrix. Without validation → `validacao_cliente: nao-realizada`, v1 goes alone.
4. Human checkpoint decides each matrix row and promotes (or opens a new cycle).

## 7. Error handling summary

| Situation | Behavior |
|---|---|
| Statement about the world without source | `opinion` by default |
| Stone source inaccessible or outdated | downgraded to `opinion`, `motivo_rebaixamento` recorded |
| Mixed fact + belief | split into separate items |
| Divergence caused only by opinions | never suggested `adotar-v2` |
| Matrix row undecided / `pesquisar` / `refazer-secao` | no promotion to `approved` |
| No client validation | `validacao_cliente: nao-realizada`, no v2, no matrix |
| v1 == v2 | empty matrix, note "sem divergências" |

## 8. Testing

New file `tests/studio/client-input-discipline.test.js` (contract tests, `node --test`):

1. Method frontmatter: `id`, `version`, `scope: studio-method`, `applies_to_skills` with both Skills.
2. The three classes `stone`, `opinion`, `diretriz` are defined with their destinations.
3. The rule "sem fonte → opinion por padrão" is present.
4. §4: v1 always exists; v2 and matrix only with validation; `validacao_cliente: nao-realizada`.
5. §5 lists the four never-does.
6. Template: `state: draft`, never `state: approved`; `approved_by: null`, `approved_at: null`,
   `source: "studio:skills/`.
7. Template has the three sections and every table field.
8. All `acao_sugerida` values present.
9. Matrix rules 1–4 present, including "only opinions → never `adotar-v2`".
10. No banned tokens in the new files.
11. `brand-strategy-formulation` at `0.3.0-experimental` with top changelog entry; the `WORK`/`CALLER`
    evidence phrase is gone; references `client-input-discipline`, step 0, `view: v1`, validation mode.
12. `content-strategy-formulation` at `0.4.0-experimental` with changelog; "`in-NN` só de stone",
    `view: v1`, validation mode.
13. `strategic-brand-development` at `0.2.0-experimental`; Evidence row no longer says "explicit
    operator/Work input".
14. `MANIFEST.yaml` registers the new Method and template, and the files exist.

Existing tests asserting the old versions, steps or wording of the two Skills and the Method are updated
in the same commit as the change they cover. Success criterion: the full suite fails only on the 7
known baseline failures.

## 9. Execution

Branch `feat/stone-opinion-two-views` in worktree `.worktrees/stone-opinion`, cut from
`feat/claim-verification` (40d24ef) because main had not yet been fast-forwarded. Commits use explicit
paths only.

## 10. Out of scope (follow-up)

- `campaign-concept-development` (no Studio Skill yet; adopts the Method when created).
- Executable gate `creatio-os intake check` validating the register (approach C) — backlog.
- Any change to `claim-verification`.

## 11. Rejected alternatives

- **B — extend `strategic-brand-development` §2 only**: smaller, but makes `content-strategy-formulation`
  depend on a brand Method and leaves Two-Views without a natural home.
- **C — A plus an executable gate now**: more robust, but adds code and a CLI before the register format
  has been used in practice.
- **Two classes only (stone/opinion)**: forces declared business decisions and constraints into either
  "evidence" or "belief", both wrong.
