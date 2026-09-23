# Performance Report — Studio `performance-analysis` capability (Design Spec)

Status: approved design (sections 1–4 approved in brainstorming, 2026-09-22)
Path: architectural
Origin: gap analysis of `anthropics/knowledge-work-plugins` → `marketing/performance-report`
Scope: Studio methodology layer only (agent, skill, method, templates, QA, standards, content-strategy loop closure). No connector code.

## 1. Problem

The Studio produces content for a period (themes → creative brief → pieces) but never looks back at how that content performed. There is no post-publication step anywhere in the pipeline, no `measure` tool class, and no producer for the client-instance `analytics/` directory — even though three existing artifacts already expect one:

- the client-instance `analytics/` README ("relatórios e métricas de performance … aprendizados que devem alimentar a estratégia");
- `content-strategy-formulation` step 2, which already reads `analytics/*` as non-blocking complementary context;
- `evidence-before-assertion`, which already covers "performance de canal" and lists `analytics/` as approved context.

The loop is latent; it only lacks a producer.

## 2. User decisions (binding)

| Decision | Choice |
|---|---|
| Data source | Real integration with platforms (new `measure` tool_capability class; per-Vertical credentials; explicit unavailability handling) |
| Owner | New (6th) Studio agent `performance-analyst` |
| Feedback loop | Output feeds the next content-strategy cycle |
| Approach | One skill producing two artifacts: a client-facing performance report (PO4 deliverable) and a compact strategic-insights file consumed by content strategy |
| Blocking granularity | Per channel, not per report |
| Piece ↔ post linkage | Append-only publication ledger (not a field on the approved piece) |

## 3. Constraints discovered

| Constraint | Source | Implication |
|---|---|---|
| `studio/` may contain only `.md`/`.yaml`/`.yml` | `tests/studio/architecture.test.js` W5 [F] | Connector code cannot live in Studio. Studio declares `tool_capabilities` (opaque `tool_id` + `class`) only. |
| SKILL.md must not contain `write_location`, `output_artifact(s)`, `contract_ref`, Vertical paths | W5-FINAL [C] | Every concrete path stays "defined by the consuming Vertical". |
| SKILL.md must declare `source: "studio:skills/<dir>"` | W5-FINAL [E] | `source: "studio:skills/performance-analysis"`. |
| Agent/skill/standard counts are additive floors | W5 [C]/[D]/[E] | Adding an agent and a skill breaks nothing. |
| PO3 reads `<dir>/SKILL.md` manifest entries as Capability ids; never parses the body | `src/product-operations/capabilityRegistry.js` | Registering `performance-analysis/SKILL.md` in `studio/MANIFEST.yaml` is sufficient for PO3. `realizes_capability` must equal the directory name. |
| PO4 `deliverable.type` is a free non-empty string | `src/product-operations/deliverableModel.js` `createDeliverable` | `performance-report` needs no code change. |
| PO6 feedback/learning is qualitative and explicitly "Not Analytics" | `feedbackModel.js`, `learningModel.js` | PO6 is not the ingestion point for platform metrics. |
| The production workflow grants no `class: publish` tools; publication happens outside it | `studio/skills/multichannel-adaptation/SKILL.md` step 6 | Pieces are already `approved` when published; post-approval mutation of a piece is not acceptable. |
| `human-checkpoint-always` requires `approved_by`/`approved_at` on every promotion | `studio/standards/human-checkpoint-always.md` | Both artifacts are born `draft` and promoted at a human checkpoint. |

## 4. Architecture and boundaries

| Layer | Owns |
|---|---|
| **Studio** (this spec) | Agent, skill, `measure` class declaration, quantitative discipline (Method), deliverable + insights templates, QA criteria, standards enforcement, content-strategy consumption rule |
| **Vertical / adapter** (out of scope, follow-up spec) | Concrete connector binding for `measure` tool_ids, credentials, write paths, the post-publication workflow step, population of the publication ledger |

This mirrors the existing `publish` pattern: `blotato` and `instagram-publisher` are opaque `tool_id`s in Studio, resolved by the runtime.

## 5. Components

### 5.1 Files

| File | Change |
|---|---|
| `studio/agents/performance-analyst.agent.yaml` | New |
| `studio/skills/performance-analysis/SKILL.md` | New |
| `studio/methods/platform-metrics-analysis.md` | New |
| `studio/templates/performance-report.template.md` | New |
| `studio/templates/performance-insights.template.md` | New |
| `studio/qa/performance-report-qa-criteria.md` | New |
| `studio/MANIFEST.yaml` | Register the 6 new files in their families |
| `studio/standards/evidence-before-assertion.md` | `0.2.0-experimental` → `0.3.0-experimental` |
| `studio/standards/context-grounded.md` | `0.1.0-experimental` → `0.2.0-experimental` |
| `studio/standards/human-checkpoint-always.md` | `0.1.0-experimental` → `0.2.0-experimental` |
| `studio/skills/content-strategy-formulation/SKILL.md` | `0.1.0-experimental` → `0.2.0-experimental` |
| `tests/studio/performance-analysis.test.js` | New |

`studio/skills/multichannel-adaptation/SKILL.md` is **not** changed (the earlier `publication_ref`-on-piece idea was replaced by the ledger, §5.4).

### 5.2 Agent — `performance-analyst`

```yaml
agent:
  id: performance-analyst
  version: "0.1.0-experimental"
  name: "Analista de Performance"
  title: "Performance Analyst"
  icon: "📊"
  responsibility: >
    Medir o desempenho do conteúdo publicado num período a partir de dados
    reais de plataforma, produzir o relatório de performance para o cliente
    e condensar sinais estratégicos para o próximo ciclo de estratégia de
    conteúdo — sem decidir a estratégia e sem publicar.
  invokes_skills: [performance-analysis]
  satisfies_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
  context_capabilities:
    can_read: [brand, strategy, project-period, channel-history, analytics]
    can_write: [project-period, analytics]
```

### 5.3 Skill — `studio/skills/performance-analysis/SKILL.md`

Frontmatter:

```yaml
id: platform-performance-report
realizes_capability: performance-analysis
applies_to_method: platform-metrics-analysis
version: "0.1.0-experimental"
applies_to_agents: [performance-analyst]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
deliverable_kind: performance-report
deliverable_template: studio/templates/performance-report.template.md
input_kind: platform-metrics
source: "studio:skills/performance-analysis"
tool_capabilities:
  - tool_id: supermetrics
    class: measure
  - tool_id: amplitude
    class: measure
  - tool_id: hubspot
    class: measure
  - tool_id: klaviyo
    class: measure
```

Capability vs Skill: the Capability `performance-analysis` is the competence; the Skill `platform-performance-report` is the real-platform-data realization. A future manual-upload realization can be added under the same Capability without renaming.

No `class: publish` tool is ever declared: the analyst never publishes.

Operational framework (8 steps):

1. **Fix scope** — measurement window, channels (`target_channels`), approved `themes.md` of the period, approved `strategy/content-pillars.md` and `strategy/objectives.md`, and the period's publication ledger (§5.4) if present.
2. **Resolve `measure` capability per channel** — for each channel, find a bound and authenticated `class: measure` tool. Missing → channel status `blocked:METRICS_CAPABILITY_UNAVAILABLE`.
3. **Pull metrics** — per dataset record `tool_id`, `pulled_at`, requested window, returned window, and the platform's definition of each metric. Invocation error → `blocked:METRICS_FETCH_FAILED` with reason. Available but not invoked → `blocked:METRICS_FETCH_NOT_ATTEMPTED`.
4. **Normalize** per channel. Anything the platform did not return is `not_available` — never imputed, interpolated or estimated. Returned window narrower than requested (e.g. platform retention limits) → channel status `partial` with the actual window declared.
5. **Attribute** — only posts present in the publication ledger are attributed to `pillar_id`/`theme_id` (via the referenced piece). All other posts are listed as "não atribuídos". No ledger → every post is unattributed and pillar-level signals are omitted with an explicit statement.
6. **Compare** — against the most recent `approved` performance report in `analytics/` (if any) and against `strategy/objectives.md`. Absent prior report → declared, not skipped silently.
7. **Write** the performance report (PO4 deliverable, `state: draft`) and the insights file (`state: draft`) in the instance `analytics/` area (concrete path defined by the Vertical).
8. **Human checkpoint** (`kind: content-approval`, existing kind) — both artifacts promoted together; the insights file cannot be `approved` unless its `derived_from_report` is approved in the same checkpoint.

Blocking semantics:

| Condition | Result |
|---|---|
| ≥1 channel `complete` or `partial` | Report proceeds; blocked channels listed in a mandatory "Cobertura" section with their code |
| 0 channels with data | Skill `BLOCKED`; no report, no insights; per-channel codes recorded |

Codes (mirroring the `ASSET_GENERATION_*` pattern): `METRICS_CAPABILITY_UNAVAILABLE`, `METRICS_FETCH_FAILED`, `METRICS_FETCH_NOT_ATTEMPTED`.

### 5.4 Method — `studio/methods/platform-metrics-analysis.md`

Frontmatter: `id: platform-metrics-analysis`, `scope: studio-method`, `applies_to_skills: [platform-performance-report]`, `applies_to_agents: [performance-analyst]`, `status: methodology`.

Discipline:

1. **Window integrity** — every number covers exactly the window the report declares, or the channel is `partial` with the actual window stated.
2. **Platform-specific definitions** — a metric name is never compared across platforms as if equivalent (e.g. "alcance" on Meta vs LinkedIn); cross-channel comparison uses only metrics whose definitions are recorded as comparable.
3. **No imputation** — missing data stays missing and declared.
4. **Correlation ≠ causation** — the report may state that a format/pillar co-occurred with a result, never that it caused it.
5. **Attribution only via the ledger** — no inferred matching of posts to pieces by date, caption similarity or any heuristic.
6. **Provenance on every number** — `tool_id` + `pulled_at` + window.

Confidence rule (mechanically checkable by QA):

| Level | Criteria |
|---|---|
| alta | Same direction in ≥2 consecutive periods, complete coverage |
| média | 1 period, complete coverage, ≥3 attributed posts |
| baixa | Anything else |

Publication ledger (input contract; populated by a human today, by a `publish` tool after a `publication-approval` checkpoint in the future): one append-only `publications.yaml` per period, concrete path defined by the Vertical. Entries are never edited or deleted; a correction is a new entry.

```yaml
- piece_ref: <path of the piece relative to the period root>@v<version>
  channel: <channel id>
  platform_post_ref: <platform post id or URL>
  published_at: <ISO8601>
  recorded_by: <"human:<name>" | "tool:<tool_id>">
```

### 5.5 Templates

**`performance-report.template.md`** — follows `brand-audit-report.template.md`: `artifact_family: deliverable`, `deliverable_type: performance-report`, `output_skill: platform-performance-report`, PO4 record frontmatter (`state: draft`, lifecycle `draft → proposed → approved → archived`). Body sections:

1. Resumo executivo
2. Escopo e janela
3. Cobertura (per channel: `complete | partial | blocked:<CODE>`, actual window, `tool_id`, `pulled_at`)
4. Resultados por canal (tables; each with provenance line)
5. Resultados por pilar/tema (attributed posts only)
6. Posts não atribuídos
7. Comparação com período anterior e com objetivos
8. Observações e hipóteses (hypotheses labelled as such)
9. Limitações

**`performance-insights.template.md`** — `artifact_family: analytics-insight` (not a PO4 deliverable). Frontmatter:

```yaml
id: performance-insights
state: draft
version: 1
period: "{period}"
window: { start: "{ISO8601}", end: "{ISO8601}" }
derived_from_report: <performance-report deliverable id>
coverage:
  channels_measured: []
  channels_blocked: []        # [{ channel, code }]
  attributed_posts: 0
  unattributed_posts: 0
generated_by: "agent:performance-analyst"
approved_at: null
approved_by: null
source: "studio:skills/performance-analysis"
supersedes: null
```

Body: *Sinais por pilar*, *Sinais por canal/formato* — each signal: observation (anchored to a report section), hypothesis (labelled), confidence (`alta | média | baixa` + reason), suggestion (`manter | reforçar | testar variação | revisar`). Then *O que não dá para concluir*. No raw tables — numbers live in the report. The analyst suggests; the content-strategist decides.

### 5.6 QA — `studio/qa/performance-report-qa-criteria.md`

Closed mechanical checks (PASS / PASS_WITH_WARNINGS / FAIL), following `brand-audit-qa-criteria.md`:

- every number has `tool_id` + `pulled_at` + window;
- declared window equals dataset windows, or the channel is `partial`;
- no value marked estimated/imputed;
- every blocked channel appears in "Cobertura" with a valid code;
- every attributed post exists in the ledger; every other post appears in "não atribuídos";
- every insight confidence matches the confidence rule;
- insights `derived_from_report` resolves to this report.

### 5.7 Standards

- All three universal standards: add `performance-analyst` to `enforced_by`; add a `changelog` entry.
- `evidence-before-assertion` only: one new row in the semantic table — a platform metric is valid evidence only with `tool_id` + `pulled_at` + window, per `platform-metrics-analysis`.
- No new standard.

### 5.8 `content-strategy-formulation` → 0.2.0-experimental

Add the skill's first `changelog`. Changes:

- **Step 2**: read the most recent `approved` `performance-insights` in `analytics/`. Non-blocking. `draft` insights are ignored. None found, or not from the immediately previous period → declared in "Suposições e lacunas assumidas".
- **Step 4**: a theme may cite an insight as evidence (`insight:{period}#{pillar_id}`). A `baixa`-confidence insight is never sole evidence; it must be paired with a context document.
- **Pillar guard**: insights never create or remove pillars (consistent with step 3). A `revisar` signal on a pillar becomes a flag in "Suposições e lacunas assumidas" for strategic review; the content-strategist does not act on it.

## 6. Data flow

```
Period N
  content-strategist → themes.md (approved)
  multichannel-producer → pieces (approved at final checkpoint)
  [publication — outside workflow today] → publications.yaml (append-only)
  end of window
  performance-analyst (performance-analysis)
    reads: themes, objectives, content-pillars, publications.yaml, prior approved report
    calls: measure tools per channel
    writes: performance-report (PO4, draft) + analytics/performance-insights-{period} (draft)
  human checkpoint (content-approval) → both approved
Period N+1
  content-strategist step 2 → latest approved insights → themes.md evidence / lacunas
```

## 7. Error handling summary

| Situation | Behaviour |
|---|---|
| No `measure` tool for a channel | `blocked:METRICS_CAPABILITY_UNAVAILABLE`, listed in Cobertura |
| Tool call fails | `blocked:METRICS_FETCH_FAILED` + reason |
| Tool available, not invoked | `blocked:METRICS_FETCH_NOT_ATTEMPTED` |
| Narrower returned window | `partial` + actual window |
| All channels blocked | Skill `BLOCKED`, nothing written |
| No ledger | All posts unattributed; pillar signals omitted and declared |
| No prior approved report | Comparison section states absence |
| Insights stale / missing (consumer side) | Declared in "Suposições e lacunas assumidas" |

## 8. Testing

New `tests/studio/performance-analysis.test.js`:

1. `studio/MANIFEST.yaml` lists the 6 new files in the right families; all exist.
2. Agent YAML parses; `invokes_skills` contains `performance-analysis`; satisfies the 3 universal standards; `can_write` includes `analytics`.
3. Skill frontmatter: `realizes_capability` equals directory name; `applies_to_method` and `deliverable_template` resolve to existing files; ≥1 `class: measure` tool; no `class: publish` tool; `source` is `studio:skills/performance-analysis`.
4. Skill declares the 3 `METRICS_*` codes; Method declares the confidence rule and the 5 ledger fields.
5. Neither new template ships `state: approved`; insights template declares `derived_from_report` and `coverage`.
6. `content-strategy-formulation` references `performance-insights` and requires `approved`.
7. `buildCapabilityRegistry` (PO3) exposes `performance-analysis`.
8. The 3 universal standards list `performance-analyst` in `enforced_by`.

Regression gate: the new test plus `tests/studio/architecture.test.js`, `tests/lib/capabilityRegistry.test.js`, `tests/lib/capabilityRegistryClientMode.test.js`, `tests/lib/capabilityModel.test.js`, `tests/product-operations/v1c1StudioDistributionIntegration.test.js`, `tests/product-operations/po7CrossDomainValidation.test.js`, `tests/product-operations/v1c1CapabilityBinding.test.js`, `tests/installer/v1c1StudioInstaller.test.js` (baseline 253/253 pass).

## 9. Execution

Through the AI-LOOP orchestrator (`creatio-os loop start`, Claude = Creator, Codex = Critic), two work units:

- **WU1** — agent, skill, Method, templates, QA, manifest, standards, new test. Allowed paths: exactly the files in §5.1 except `content-strategy-formulation`. Forbidden: `src/**`, `platform-core/**`, other `studio/skills/**`.
- **WU2** — `content-strategy-formulation` 0.2.0. Depends on WU1 artifact names.

Each loop run is confirmed with the user before starting (it consumes Codex API usage).

## 10. Out of scope (follow-up specs)

- Concrete connector binding for `measure` tool_ids and per-Vertical credentials. Candidate MCP connectors (supermetrics, amplitude, hubspot, klaviyo) are configured but unauthenticated in the current environment; they must be authorized before any real run.
- Post-publication workflow step in the consuming Vertical and population of `publications.yaml`.
- Pre-existing drift: `brand-strategist` missing from the universal standards' `enforced_by`; `studio/standards/` has more files than the manifest lists.

## 11. Rejected alternatives

| Alternative | Why rejected |
|---|---|
| Client pastes metrics manually | User chose real platform integration; remains possible as a second realization of the same Capability |
| PO6 feedback/learning as ingestion point | PO6 is qualitative and explicitly not analytics |
| `publication_ref` field on the piece | Would mutate an approved artifact; publication happens outside the production workflow |
| New quantitative standard | Standards are universal authoring rules; the discipline is skill-specific → Method |
| Block the whole report on any channel failure | An honest partial report is more useful than none; no number is fabricated either way |
| Existing agent (content-strategist / quality-reviewer) owns analysis | User chose a dedicated agent; keeps strategist from grading its own strategy |
