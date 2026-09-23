# Competitive Brief — Studio `competitive-source-capture` + `competitive-analysis` capabilities (Design Spec)

Status: approved design (sections 1–4 approved in brainstorming, 2026-09-23)
Path: architectural
Origin: gap analysis of `anthropics/knowledge-work-plugins` → `marketing/competitive-brief`
Scope: Studio methodology layer only (agent, two skills, method, templates, QA, standards, two consumer updates). No connector code, no Vertical.

## 1. Problem

The upstream `competitive-brief` skill researches the live web (competitor sites, blogs, social, job postings, reviews) to *generate* claims. Every Studio skill today works from approved canonical Context or from a pre-captured corpus. Porting the upstream skill as-is would introduce a class of evidence the Studio standards do not govern: live, unfrozen, externally sourced claims about third parties, mixed with whatever the client believes about its competitors.

The Studio also has no producer for competitive evidence, although two skills need it:

- `brand-strategy-formulation` — positioning and differentiation are relative to competitors, and `studio/context-templates/brand/positioning.md` asks "O que o torna diferente dos concorrentes do nicho".
- `content-strategy-formulation` — choosing period themes benefits from knowing which topics and formats competitors cover or leave open.

## 2. User decisions (binding)

| # | Question | Decision |
|---|---|---|
| D1 | What is the brief for? | **Both consumers**: positioning input for `brand-strategy-formulation` and content-gap input for `content-strategy-formulation`. One collection, two analysis sections. |
| D2 | What counts as evidence about a competitor? | **Public sources + client-supplied research.** Each corpus item carries `origin: public` or `origin: client-supplied`. Third-party tool estimates (Similarweb, Ahrefs) are out of scope for this spec. |
| D3 | Who captures public sources? | **Two phases**: a capture phase (live via a `class: research` tool, or manual) writes a frozen corpus; a human approves the corpus; an analysis phase reads only the approved corpus and never browses. |
| D4 | Which agent owns it? | **A new agent, `competitive-researcher`**, which invokes both skills. `brand-strategist` stays a synthesizer of approved evidence ("não substitui Research"). |

## 3. Constraints discovered

- **CRU1 precedent** (`studio/methods/public-source-brand-assessment.md`, `studio/skills/brand-assessment/SKILL.md`): the analysis skill "does not crawl or browse. The corpus is provided." Each source carries URL, capture date and access note. Four uncertainty levels (`OBSERVED`, `SUGGESTS`, `INDICATES`, `CANNOT_BE_DETERMINED_FROM_PUBLIC_SOURCES`) and an output discipline of observations, not recommendations. This spec reuses that discipline for the analysis phase.
- **performance-report precedent** (`studio/methods/platform-metrics-analysis.md`): a skill that fetches through declared `tool_capabilities` must record provenance per datum and declare closed blocking codes.
- **PO3**: each `studio/skills/<dir>/SKILL.md` is one Capability, and `realizes_capability` must equal the directory name. Two phases therefore mean two capabilities.
- **Tool classes** are free-form strings (`generate`, `publish`, `measure` exist today); nothing in `src/` validates them. `class: research` is new.
- **Studio bans** (tests under `tests/studio/`, `tests/adapters/w8-architecture.test.js`): only `.md`/`.yaml`/`.yml` under `studio/`; no `clients/<slug>/`, `/.claude/`, `states:`/`steps:` lists, `-workflow`/`-registry` names or `monthly-content-planning`; each `SKILL.md` carries `source: "studio:skills/<dir>"`; templates never contain `state: approved`; no `studio/` `.md` may contain the literal substring `adapters/` (W8 BOUND-3).
- **Read scopes**: `brand-strategist` already reads `project-period`; `content-strategist` does not (`can_read: [brand, strategy, design-system, analytics, channel-history]`).

## 4. Architecture and boundaries

```
Work inputs            capture                checkpoint 1           analysis               checkpoint 2
───────────────   →   ──────────────   →   ─────────────────   →   ───────────────   →   ──────────────
competitors            corpus (draft)       human approves          brief (draft)          human approves
reference date         public +             competitor list         reads approved         → consumers read
scope                  client-supplied      and sources             corpus only            the approved brief
client research
```

- Capability `competitive-source-capture` (skill `competitive-source-capture`) produces a `competitive-corpus`.
- Capability `competitive-analysis` (skill `competitive-brief`) produces a `competitive-brief`.
- Both follow the method `competitive-evidence-discipline`.
- Both artifacts live in the client instance's `project-period` area; the concrete path is owned by the consuming Vertical binding, as in every Studio skill.
- The Studio never discovers competitors on its own and never recommends; the human decides.

## 5. Components

### 5.1 Files

| Action | Path | Responsibility |
|---|---|---|
| Create | `studio/methods/competitive-evidence-discipline.md` | Origins, ceiling rule, uncertainty levels, corpus format, capture rules, what the analysis must not infer |
| Create | `studio/skills/competitive-source-capture/SKILL.md` | Capture skill; only skill with a tool (`class: research`) |
| Create | `studio/skills/competitive-analysis/SKILL.md` | Analysis skill `competitive-brief`; no tools |
| Create | `studio/agents/competitive-researcher.agent.yaml` | Agent invoking both skills |
| Create | `studio/templates/competitive-corpus.template.md` | Corpus skeleton |
| Create | `studio/templates/competitive-brief.template.md` | Brief skeleton |
| Create | `studio/qa/competitive-brief-qa-criteria.md` | Closed QA checks for the brief |
| Modify | `studio/standards/evidence-before-assertion.md` → 0.4.0-experimental | `enforced_by` + semantic-table row |
| Modify | `studio/standards/context-grounded.md` → 0.3.0-experimental | `enforced_by` |
| Modify | `studio/standards/human-checkpoint-always.md` → 0.3.0-experimental | `enforced_by` |
| Modify | `studio/skills/brand-strategy-formulation/SKILL.md` → 0.2.0-experimental | Optional read of the approved brief |
| Modify | `studio/skills/content-strategy-formulation/SKILL.md` → 0.3.0-experimental | Optional read of brief §5 |
| Modify | `studio/agents/content-strategist.agent.yaml` | Add `project-period` to `can_read` |
| Modify | `studio/MANIFEST.yaml` | Register the new files |
| Create | `tests/studio/competitive-analysis.test.js` | Contract test (§8) |

### 5.2 Agent — `competitive-researcher`

```yaml
agent:
  id: competitive-researcher
  version: "0.1.0-experimental"
  name: "Pesquisador de Mercado"
  title: "Competitive Researcher"
  icon: "🔭"
  responsibility: >
    Capturar fontes sobre os concorrentes informados pelo operador e
    produzir um brief competitivo apenas a partir do corpus aprovado.
    Observa e interpreta com nível de incerteza declarado; nunca
    descobre concorrentes por conta própria, nunca recomenda e nunca
    aprova sozinho — produz o insumo para o checkpoint humano.
  invokes_skills: [competitive-source-capture, competitive-analysis]
  satisfies_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
  context_capabilities:
    can_read: [brand, strategy, project-period]
    can_write: [project-period]
```

### 5.3 Skill — `competitive-source-capture`

Frontmatter: `id: competitive-source-capture`, `realizes_capability: competitive-source-capture`, `applies_to_method: competitive-evidence-discipline`, `applies_to_agents: [competitive-researcher]`, `enforced_by_standards` (the three universal standards), `deliverable_kind: competitive-corpus`, `deliverable_template: studio/templates/competitive-corpus.template.md`, `input_kind: competitor-set`, `source: "studio:skills/competitive-source-capture"`, `tool_capabilities` with a single `class: research` entry (web search + fetch, read-only).

Inputs (from the Work):

- competitor set, 1..N entries of `{name, domain}` — required;
- reference date (ISO) — required;
- scope statement: surfaces in scope (site, blog, public social, job postings) and explicitly out of scope — required;
- client-supplied research (files or notes) — optional.

Operational framework:

1. Verify inputs; missing competitor set → `COMPETITOR_SET_MISSING`.
2. Resolve a bound, authenticated `class: research` tool; none → `RESEARCH_CAPABILITY_UNAVAILABLE`. The operator may then attach captures manually in the corpus format; the rest of the flow is unchanged.
3. For each competitor × in-scope surface, capture sources. Each source records `source_id`, `competitor`, `url` (or access path), `captured_at`, `origin: public`, `access_note`, `captured_by` (`tool:<tool_id>` or `manual`) and a short `excerpt` of the relevant passage — never the whole page.
4. A source that fails (error, paywall, login wall, geo block) goes to "Fontes não capturadas" with its reason (`SOURCE_CAPTURE_FAILED`, per source, non-blocking). Access barriers are never bypassed.
5. Add client-supplied items with `origin: client-supplied`, `supplied_by`, `supplied_at` and the excerpt.
6. Competitors the capture happens to notice but the operator did not list go to "Concorrentes sugeridos, não incluídos" — they are never captured or analysed without operator inclusion.
7. Write the corpus with `state: draft`.

### 5.4 Skill — `competitive-analysis` (`id: competitive-brief`)

Frontmatter: `id: competitive-brief`, `realizes_capability: competitive-analysis`, `applies_to_method: competitive-evidence-discipline`, `applies_to_agents: [competitive-researcher]`, `enforced_by_standards` (the three), `deliverable_kind: competitive-brief`, `deliverable_template: studio/templates/competitive-brief.template.md`, `input_kind: competitive-corpus`, `source: "studio:skills/competitive-analysis"`. **No `tool_capabilities`.**

Operational framework:

1. Read the corpus; if it is not `state: approved` → `CORPUS_NOT_APPROVED`.
2. Read the method before any interpretive claim.
3. Per competitor, write observations citing `source_id`, each with an uncertainty level.
4. Write the comparative positioning section (value proposition, differentiation, narrative). A positioning map may only use axes derived from the corpus, and each placement cites sources.
5. Write the content-gap section: topic × competitor and format × competitor matrices, each non-empty cell citing `source_id`. A gap is an observation ("nenhum concorrente do corpus publica X"), never "o cliente deveria fazer X".
6. Record tensions where a `client-supplied` item contradicts a `public` one; do not pick a side.
7. List uncertainties (`CANNOT_BE_DETERMINED_FROM_CORPUS`) and next questions (what additional capture would change the conclusions).
8. Write the brief with `state: draft`.

What the skill does not do: browse, discover competitors, recommend, score, or treat the client's own brand as a subject of the brief.

### 5.5 Method — `competitive-evidence-discipline`

Frontmatter: `id: competitive-evidence-discipline`, `scope: studio-method`, `applies_to_skills: [competitive-source-capture, competitive-brief]`, `applies_to_agents: [competitive-researcher]`.

Content:

- **Origins** table: `public` (captured from the competitor's or a third party's public surface) and `client-supplied` (the client's notes, battlecards, lost-deal reports, own studies).
- **Uncertainty levels**: `OBSERVED`, `SUGGESTS` (≥2 sources), `INDICATES`, `CANNOT_BE_DETERMINED_FROM_CORPUS` — same semantics as CRU1, adapted to the corpus.
- **Ceiling rule**: a claim about a competitor supported only by `client-supplied` items is at most `INDICATES`. It is the client's account, not the competitor's.
- **Contradiction rule**: `client-supplied` vs `public` contradictions are recorded as tensions, never resolved silently.
- **Corpus format**: the source fields listed in §5.3, with `source_id` unique within the corpus.
- **Capture rules**: no bypassing access barriers; short excerpts only; failed sources recorded; capture date is the tool's retrieval date or the operator's manual capture date.
- **Must not infer**: internal strategy or motives, financials not publicly disclosed, audience reception, causation from frequency, anything beyond the reference date.
- **Output discipline**: observations, interpretations and questions — never recommendations.

### 5.6 Templates

`competitive-corpus.template.md` — frontmatter `artifact_family: evidence-corpus`, `deliverable_type: competitive-corpus`, `output_skill: competitive-source-capture`, `state: draft`, `reference_date`, `competitors`, `approved_at: null`, `approved_by: null`. Body sections: `## 1. Escopo e concorrentes`, `## 2. Fontes` (one entry per source with the §5.3 fields), `## 3. Fontes não capturadas`, `## 4. Concorrentes sugeridos, não incluídos`.

`competitive-brief.template.md` — frontmatter `artifact_family: deliverable`, `deliverable_type: competitive-brief`, `output_skill: competitive-brief`, `state: draft`, `corpus_ref`, `reference_date`, `competitors`, `approved_at: null`, `approved_by: null`. Body sections:

1. `## 1. Resumo executivo`
2. `## 2. Escopo, concorrentes e corpus`
3. `## 3. Perfil por concorrente`
4. `## 4. Posicionamento comparado`
5. `## 5. Lacunas de conteúdo`
6. `## 6. Tensões`
7. `## 7. Incertezas`
8. `## 8. Próximas perguntas`

### 5.7 QA — `studio/qa/competitive-brief-qa-criteria.md`

Frontmatter: `scope: qa`, `applies_to_deliverable_type: competitive-brief`, `applies_to_skill: competitive-brief`. Summary table of nine closed checks:

| id | Check |
|---|---|
| `required-sections-present` | The eight sections exist in order |
| `frontmatter-valid` | Required frontmatter fields present |
| `corpus-ref-approved` | `corpus_ref` points to a corpus with `state: approved` |
| `source-ids-resolve` | Every cited `source_id` exists in that corpus |
| `uncertainty-tag-present` | Every interpretive claim carries one of the four levels |
| `client-supplied-ceiling` | No claim backed only by `client-supplied` items is above `INDICATES` |
| `tensions-declared` | Every client-supplied vs public contradiction appears in §6 |
| `uncaptured-sources-declared` | The corpus's failed sources are acknowledged in §2 or §7 |
| `no-recommendations` | No prescriptive statement ("deveria", "recomendamos") |

### 5.8 Standards

- `evidence-before-assertion` → 0.4.0-experimental: add `competitive-researcher` to `enforced_by`, a changelog entry, and a semantic-table row — "afirmação sobre concorrente (posicionamento, oferta, conteúdo, preço)" requires "`source_id` de um `competitive-corpus` aprovado, com nível de incerteza; origem `client-supplied` isolada nunca acima de `INDICATES`, conforme `studio/methods/competitive-evidence-discipline.md`".
- `context-grounded` and `human-checkpoint-always` → 0.3.0-experimental: add `competitive-researcher` to `enforced_by`, changelog entry; no rule change.

### 5.9 Consumers

`brand-strategy-formulation` → 0.2.0-experimental:

- Reads the most recent `competitive-brief` with `state: approved`, if any; non-blocking, and never required.
- Respects the brief's uncertainty levels; never upgrades them.
- Citation format `brief:{reference_date}#{section}`.
- A differentiation claim backed only by an `INDICATES`-level brief item must also cite an approved Context document.

`content-strategy-formulation` → 0.3.0-experimental:

- Step 2 also reads §5 of the most recent approved `competitive-brief`; non-blocking; absence or staleness declared in "Suposições e lacunas assumidas".
- Step 3 guard: gaps never create or remove pillars.
- Step 4: a gap may be cited as evidence as `brief:{reference_date}#gap-{n}`.

`content-strategist.agent.yaml`: add `project-period` to `can_read`.

## 6. Data flow

1. Operator opens a Work with the competitor set, reference date, scope and optional client research.
2. `competitive-researcher` runs `competitive-source-capture` → corpus `draft`.
3. Checkpoint 1: operator reviews the corpus, edits the competitor list, drops sources, approves (`approved_by`, `approved_at`).
4. `competitive-researcher` runs `competitive-brief` over the approved corpus → brief `draft`.
5. Review and QA (§5.7), then checkpoint 2: human approval.
6. `brand-strategist` and `content-strategist` may read the approved brief on their next run.

## 7. Error handling summary

| Code | Raised by | Blocking | Operator action |
|---|---|---|---|
| `COMPETITOR_SET_MISSING` | capture | yes | Provide the competitor set |
| `RESEARCH_CAPABILITY_UNAVAILABLE` | capture | yes for live capture | Authorize a research tool, or attach captures manually |
| `SOURCE_CAPTURE_FAILED` | capture, per source | no | Recorded under "Fontes não capturadas" |
| `CORPUS_NOT_APPROVED` | analysis | yes | Approve the corpus at checkpoint 1 |

## 8. Testing

New file `tests/studio/competitive-analysis.test.js`, modelled on `tests/studio/performance-analysis.test.js`:

1. Method declares both origins, the four levels and the `INDICATES` ceiling.
2. Both templates ship as `state: draft`, never `state: approved`; brief template has the eight sections in order; corpus template has its four sections.
3. Capture skill: frontmatter, `realizes_capability` equals directory, only `class: research` tools, declares `COMPETITOR_SET_MISSING`, `RESEARCH_CAPABILITY_UNAVAILABLE`, `SOURCE_CAPTURE_FAILED`.
4. Analysis skill: frontmatter, no `tool_capabilities`, declares `CORPUS_NOT_APPROVED`.
5. Agent invokes both skills under the three standards.
6. QA criteria list the nine check ids in the summary table.
7. Standards versions, `enforced_by` and the new semantic-table row.
8. `MANIFEST.yaml` registers every new file, and each exists.
9. PO3 registry exposes both capabilities as Studio-declared.
10. Consumers: version bumps, changelog entries, citation formats, pillar guard, `content-strategist` reads `project-period`.

Existing assertions that pin versions must move with this spec: `tests/studio/performance-analysis.test.js` tests [8] (standards at 0.3.0 / 0.2.0 / 0.2.0) and [6] (`content-strategy-formulation` at 0.2.0) change from exact-version to "changelog records the performance-report version" assertions, so the performance loop stays covered without blocking later bumps.

Gates: the existing Studio gate files plus `tests/adapters/w8-architecture.test.js` stay green; full suite green on `main`.

## 9. Execution

Inline execution with TDD per task (append test → FAIL → implement → PASS → commit with explicit paths), on a feature branch from `main`, as done for performance-report. The implementation plan will split work into: method; templates; capture skill; analysis skill; agent; QA; standards; manifest + registry; brand consumer; content consumer.

## 10. Out of scope (follow-up specs)

- Third-party tool estimates (Similarweb, Ahrefs) as a third origin — the `origin` field is designed to admit it later.
- Continuous or scheduled competitive monitoring.
- Any Vertical binding (concrete paths, state machine).
- Authorizing a real `class: research` connector.

## 11. Rejected alternatives

- **Corpus provided only (pure CRU1)**: leaves all the valuable research work to the operator.
- **Live research inside the analysis**: nothing frozen; review cannot verify what the skill saw; reruns differ.
- **Extending `brand-strategist`**: merges evidence collection with strategic interpretation, weakening `evidence-before-assertion`.
- **Reusing `quality-reviewer`**: pushes research into a review role.
- **One capability for both phases**: PO3 maps one SKILL.md to one capability, and separate phases let an operator run analysis over a hand-built corpus.
