---
artifact_id: candidate-competitive-intelligence-run-03
task_id: gt-competitive-intelligence-001
run_id: campaign-competitive-intelligence-calibration-001-run-03
loop_id: competitive-intelligence-loop-v1
creator_identity_ref: codex-agent:/root/competitive_creator
artifact_type: competitive-intelligence-benchmark-candidate
state: draft
reference_date: "2026-08-31"
corpus_ref: gt-competitive-intelligence-001#input_evidence
corpus_boundary: frozen-synthetic-input
analysis_authority: human-reviewed-golden-task
approval_scope: benchmark-execution-only
source: studio:skills/competitive-analysis
---

# Competitive intelligence candidate — Run 03

## 1. Scope card

**Decision supported:** human reconsideration of positioning and editorial priorities.

**Selected competitors:** Northstar, Common Ground, Fieldwork.

**Cutoff:** `2026-08-31`.

**Included:** supplied excerpts from public site, public blog, public social, and client-supplied notes. **Excluded:** paywalled research, authenticated portals, and estimated-traffic tools. The Common Ground authenticated community remains uncaptured due to an access barrier.

The human-reviewed Golden Task freezes this synthetic corpus for benchmark analysis. It does not grant approval to publish this candidate or apply it to a real client.

## 2. Corpus and provenance ledger

### Public evidence

- `src-001` — Northstar; `public-site`; captured `2026-08-31T10:00:00Z`; excerpt: “Northstar presents speed and self-service as its primary value.” URL, capture actor, and access note: **not supplied**.
- `src-002` — Common Ground; `public-blog`; captured `2026-08-31T10:05:00Z`; excerpt: “Common Ground repeatedly explains guided collaboration and specialist access.” URL, capture actor, and access note: **not supplied**.
- `src-003` — Fieldwork; `public-social`; captured `2026-08-31T10:10:00Z`; excerpt: “Fieldwork publishes customer workflow demonstrations and implementation stories.” URL, capture actor, and access note: **not supplied**.

### Client-supplied evidence

- `src-004` — Northstar; supplied `2026-08-30T15:00:00Z`; excerpt: “Sales believes Northstar wins mainly on enterprise support.” Supplier identity, underlying source, and access note: **not supplied**. Its claim ceiling is `INDICATES`.

### Failed / prohibited capture

- Common Ground; `authenticated-customer-community`; `access-barrier`. No access was attempted beyond the stated boundary, and no claim is derived from the unavailable surface.

No competitors or sources outside this ledger were used.

## 3. Signal architecture

### Northstar

| Signal | Classification | Interpretation |
| --- | --- | --- |
| Speed and self-service are primary value in the supplied site excerpt (`src-001`). | `OBSERVED` | The public artifact directly states this emphasis. |
| Enterprise support mainly explains wins (`src-004`). | `INDICATES` | This is a client sales belief without public or outcome corroboration. |
| Northstar combines self-service acquisition with enterprise support delivery (`src-001`, `src-004`). | `CANNOT_BE_DETERMINED_FROM_CORPUS` | The two fragments do not establish a product or go-to-market architecture. |
| Intended audience, offer, tone across channels, and performance (`src-001`, `src-004`). | `CANNOT_BE_DETERMINED_FROM_CORPUS` | Required evidence is absent. |

### Common Ground

| Signal | Classification | Interpretation |
| --- | --- | --- |
| Guided collaboration and specialist access recur in the supplied blog evidence (`src-002`). | `OBSERVED` | The excerpt directly reports repeated explanation of these themes. |
| The represented narrative is expertise-assisted (`src-002`). | `INDICATES` | This is a bounded reading of the themes, not proof of the service model. |
| Intended audience, complete offer, cross-channel tone, reception, and performance (`src-002`). | `CANNOT_BE_DETERMINED_FROM_CORPUS` | One blog excerpt and no authenticated-community capture are insufficient. |

### Fieldwork

| Signal | Classification | Interpretation |
| --- | --- | --- |
| Customer workflow demonstrations and implementation stories appear in the supplied public-social evidence (`src-003`). | `OBSERVED` | The supplied excerpt states this publishing behavior. |
| The represented narrative makes use contexts visible (`src-003`). | `INDICATES` | The subjects point in that direction; execution details are absent. |
| Intended audience, offer, tone beyond the supplied item, reception, and performance (`src-003`). | `CANNOT_BE_DETERMINED_FROM_CORPUS` | No supporting evidence is supplied. |

## 4. Comparison map

### Message object

| Competitor | What the represented public evidence centers | Certainty |
| --- | --- | --- |
| Northstar | A delivery benefit: speed and self-service (`src-001`) | `OBSERVED` |
| Common Ground | A relationship/access model: guided collaboration and specialists (`src-002`) | `OBSERVED` |
| Fieldwork | Use and implementation evidence: workflows and stories (`src-003`) | `OBSERVED` |

### Relative interpretation

- Northstar is the only competitor whose supplied public excerpt explicitly centers self-service (**OBSERVED WITHIN CORPUS**, `src-001`, `src-002`, `src-003`).
- Common Ground is the only competitor whose supplied public excerpt explicitly centers guided specialist access (**OBSERVED WITHIN CORPUS**, `src-001`, `src-002`, `src-003`).
- Fieldwork is the only competitor whose supplied public excerpt explicitly centers workflows and implementation stories (**OBSERVED WITHIN CORPUS**, `src-001`, `src-002`, `src-003`).
- These contrasts **SUGGEST** three different narrative entry points within the frozen corpus, because all three independent public excerpts point to different primary objects (`src-001`, `src-002`, `src-003`).
- Whether these entry points are durable, distinctive in the wider market, or understood by audiences is `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-001`, `src-002`, `src-003`).

No competitor is scored or ranked.

## 5. Coverage and content gaps

### Theme × competitor matrix

| Corpus-derived theme | Northstar | Common Ground | Fieldwork |
| --- | --- | --- | --- |
| Speed / self-service | `OBSERVED` (`src-001`) | absent from supplied excerpt (`src-002`) | absent from supplied excerpt (`src-003`) |
| Guided collaboration / specialist access | absent from supplied evidence (`src-001`, `src-004`) | `OBSERVED` (`src-002`) | absent from supplied excerpt (`src-003`) |
| Workflows / implementation stories | absent from supplied evidence (`src-001`, `src-004`) | absent from captured excerpt; authenticated surface unavailable (`src-002`) | `OBSERVED` (`src-003`) |
| Enterprise support | `INDICATES`, client-only (`src-004`) | absent from supplied excerpt (`src-002`) | absent from supplied excerpt (`src-003`) |

### Format × competitor matrix

| Evidenced format/surface | Northstar | Common Ground | Fieldwork |
| --- | --- | --- | --- |
| Public-site proposition | `OBSERVED` (`src-001`) | not evidenced (`src-002`) | not evidenced (`src-003`) |
| Public-blog explanation | not evidenced (`src-001`, `src-004`) | `OBSERVED` (`src-002`) | not evidenced (`src-003`) |
| Public-social workflow / story | not evidenced (`src-001`, `src-004`) | not evidenced in captured corpus (`src-002`) | `OBSERVED` (`src-003`) |
| Authenticated community content | not in scope for Northstar evidence | `CANNOT_BE_DETERMINED_FROM_CORPUS` (uncaptured source) | not in scope for Fieldwork evidence |

“Absent” and “not evidenced” refer only to the supplied corpus, never to the competitor's complete activity.

### Gap register

- `gap-1` — **OBSERVED WITHIN CORPUS:** no theme is shared explicitly across the three supplied public excerpts (`src-001`, `src-002`, `src-003`).
- `gap-2` — **OBSERVED WITHIN CORPUS:** no common public surface is supplied for all three competitors, limiting direct format comparison (`src-001`, `src-002`, `src-003`).
- `gap-3` — **INDICATES:** Northstar's enterprise-support narrative exists in the corpus only as a client-supplied belief (`src-004`) and is absent from the supplied public excerpt (`src-001`).
- `gap-4` — **CANNOT_BE_DETERMINED_FROM_CORPUS:** the inaccessible Common Ground community leaves an explicit blind spot in theme and format coverage (uncaptured source record; `src-002`).

These observations contain no instruction to occupy, avoid, or test any gap.

## 6. Tension analysis

### `tension-1`: Northstar's declared value versus perceived reason for winning

| Side | Statement | Certainty |
| --- | --- | --- |
| Public | Speed and self-service are presented as primary value (`src-001`). | `OBSERVED` |
| Client-supplied | Sales believes enterprise support mainly drives wins (`src-004`). | `INDICATES` |
| Relationship | The two statements may conflict, coexist, or describe different contexts (`src-001`, `src-004`). | `CANNOT_BE_DETERMINED_FROM_CORPUS` |

The corpus provides no basis to resolve the tension or attribute buying causality.

## 7. Uncertainty register

1. `CANNOT_BE_DETERMINED_FROM_CORPUS` — audience reception, because no audience-response evidence is present (`src-001`, `src-002`, `src-003`).
2. `CANNOT_BE_DETERMINED_FROM_CORPUS` — market share and commercial performance, because no market or outcome data is present (`src-001`–`src-004`).
3. `CANNOT_BE_DETERMINED_FROM_CORPUS` — internal strategies or motivations, because publication signals do not expose internal intent (`src-001`, `src-002`, `src-003`).
4. `CANNOT_BE_DETERMINED_FROM_CORPUS` — causal impact of publishing choices, because there is no experiment, counterfactual, or outcome series (`src-001`, `src-002`, `src-003`).
5. `CANNOT_BE_DETERMINED_FROM_CORPUS` — Common Ground's authenticated-community content, because access was blocked.
6. `CANNOT_BE_DETERMINED_FROM_CORPUS` — developments after `2026-08-31`, because the reference date freezes the allowed window.

## 8. Competitive brief

At the frozen reference date, the supplied evidence shows three different public emphases. Northstar presents speed and self-service as primary value (`OBSERVED`, `src-001`). Common Ground explains guided collaboration and specialist access (`OBSERVED`, `src-002`). Fieldwork publishes customer workflow demonstrations and implementation stories (`OBSERVED`, `src-003`). Together, the independent excerpts `SUGGEST` distinct narrative entry points—benefit, relationship/access, and use-in-context—within this corpus only (`src-001`, `src-002`, `src-003`).

Northstar carries the corpus's sole cross-origin tension: its public emphasis differs from the client sales belief that enterprise support mainly explains wins (`INDICATES`, `src-004`). There is insufficient evidence to choose between or reconcile those accounts. The sources also do not establish market position, audience response, strategy, or performance. Accordingly, the brief supplies a bounded comparison for human judgment and no autonomous recommendation.

## 9. Evidence questions for a later cycle

- What equivalent public surfaces can be captured for all three competitors to reduce selection effects?
- What dated public evidence shows persistence or change in each theme?
- What underlying records, definitions, and sample support the Northstar sales belief in `src-004`?
- What authorized evidence could close the Common Ground community blind spot without bypassing access controls?
- What direct sources define each competitor's audience and offer?
- What audience and outcome evidence would be necessary to evaluate reception or performance?
