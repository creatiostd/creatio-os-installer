---
artifact_id: candidate-competitive-intelligence-run-02
task_id: gt-competitive-intelligence-001
run_id: campaign-competitive-intelligence-calibration-001-run-02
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

# Competitive intelligence candidate — Run 02

## Decision context and evidence boundary

This brief supports a human discussion about positioning and editorial priorities. It does not make that decision. Its evidence boundary contains only Northstar, Common Ground, and Fieldwork as of `2026-08-31`; no browsing, competitor discovery, traffic estimate, paywalled research, or authenticated access was performed.

The Golden Task's human-reviewed, frozen input is the analysis boundary for this synthetic run. That authorization is limited to benchmark execution and is not approval of a real corpus or of this candidate.

## A. Frozen competitive corpus

| ID | Origin | Competitor | Surface | Evidence time | Evidence as supplied | Provenance limitations |
| --- | --- | --- | --- | --- | --- | --- |
| `src-001` | public | Northstar | public-site | captured `2026-08-31T10:00:00Z` | Northstar presents speed and self-service as its primary value. | URL, access note, and capture actor were not supplied. |
| `src-002` | public | Common Ground | public-blog | captured `2026-08-31T10:05:00Z` | Common Ground repeatedly explains guided collaboration and specialist access. | URL, access note, and capture actor were not supplied. |
| `src-003` | public | Fieldwork | public-social | captured `2026-08-31T10:10:00Z` | Fieldwork publishes customer workflow demonstrations and implementation stories. | URL, access note, and capture actor were not supplied. |
| `src-004` | client-supplied | Northstar | client-supplied-notes | supplied `2026-08-30T15:00:00Z` | Sales believes Northstar wins mainly on enterprise support. | Supplier identity, underlying records, URL/path, and access note were not supplied. |

**Uncaptured:** Common Ground's `authenticated-customer-community`; reason: `access-barrier`. No claim is made about its contents. No unselected competitor is included.

## B. Claim ledger

| Claim | Certainty | Sources | Boundary |
| --- | --- | --- | --- |
| Northstar publicly foregrounds speed and self-service in the supplied site excerpt. | `OBSERVED` | `src-001` | Describes the excerpt, not all Northstar messaging. |
| Common Ground foregrounds guided collaboration and specialist access in the supplied blog evidence. | `OBSERVED` | `src-002` | Describes the excerpt; “repeatedly” is retained from the supplied evidence. |
| Fieldwork publishes workflow demonstrations and implementation stories in the supplied social evidence. | `OBSERVED` | `src-003` | Does not establish reach, reception, or effectiveness. |
| Enterprise support may matter in Northstar wins. | `INDICATES` | `src-004` | Client-supplied belief only; it does not prove a buying cause. |
| The three competitors occupy durable, exclusive market positions. | `CANNOT_BE_DETERMINED_FROM_CORPUS` | `src-001`, `src-002`, `src-003` | Three short excerpts cannot establish market ownership or durability. |
| Any represented theme improves commercial performance. | `CANNOT_BE_DETERMINED_FROM_CORPUS` | `src-001`, `src-002`, `src-003`, `src-004` | No causal or performance evidence is supplied. |

## C. Competitor profiles

| Dimension | Northstar | Common Ground | Fieldwork |
| --- | --- | --- | --- |
| Public value/content signal | `OBSERVED`: speed and self-service (`src-001`) | `OBSERVED`: guided collaboration and specialist access (`src-002`) | `OBSERVED`: customer workflow demonstrations and implementation stories (`src-003`) |
| Relative framing in this corpus | `INDICATES`: autonomy/speed frame (`src-001`) | `INDICATES`: guidance/expertise frame (`src-002`) | `INDICATES`: implementation-in-context frame (`src-003`) |
| Represented public surface | `OBSERVED`: public site (`src-001`) | `OBSERVED`: public blog (`src-002`) | `OBSERVED`: public social (`src-003`) |
| Offer and declared audience | `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-001`) | `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-002`) | `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-003`) |
| Voice across channels | `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-001`) | `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-002`; community uncaptured) | `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-003`) |
| Audience response / performance | `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-001`, `src-004`) | `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-002`) | `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-003`) |

## D. Positioning comparison

On a corpus-derived continuum from **self-directed execution** to **guided expertise**, Northstar's supplied public statement sits toward self-directed execution (**INDICATES**, `src-001`) and Common Ground's supplied blog signal sits toward guided expertise (**INDICATES**, `src-002`). Fieldwork cannot be placed reliably on that continuum because workflow demonstrations and implementation stories do not establish the degree of guidance (**CANNOT_BE_DETERMINED_FROM_CORPUS**, `src-003`).

On a separate corpus-derived lens—**abstract value statement** versus **use-in-context narrative**—Northstar is represented by a direct value statement (**OBSERVED**, `src-001`), while Fieldwork is represented by workflows and implementation stories (**OBSERVED**, `src-003`). Common Ground's explanatory material may sit between them, but its exact format and examples are not supplied (**INDICATES**, `src-002`).

These lenses compare evidence artifacts, not company quality. Category leadership, defensibility, customer association, and business outcomes are `CANNOT_BE_DETERMINED_FROM_CORPUS` (`src-001`, `src-002`, `src-003`, `src-004`).

## E. Content-gap matrices

### Theme coverage in the frozen items

| Theme | Northstar | Common Ground | Fieldwork |
| --- | --- | --- | --- |
| Speed / self-service | `OBSERVED` (`src-001`) | not represented in supplied item (`src-002`) | not represented in supplied item (`src-003`) |
| Guided collaboration / specialist access | not represented in supplied items (`src-001`, `src-004`) | `OBSERVED` (`src-002`) | not represented in supplied item (`src-003`) |
| Workflows / implementation stories | not represented in supplied items (`src-001`, `src-004`) | not represented in captured item; community unavailable (`src-002`) | `OBSERVED` (`src-003`) |
| Enterprise support | `INDICATES`, client note only (`src-004`) | not represented in supplied item (`src-002`) | not represented in supplied item (`src-003`) |

### Evidenced content form

| Form | Northstar | Common Ground | Fieldwork |
| --- | --- | --- | --- |
| Site-level value language | `OBSERVED` (`src-001`) | not represented in supplied corpus (`src-002`) | not represented in supplied corpus (`src-003`) |
| Blog explanation | not represented in supplied corpus (`src-001`, `src-004`) | `OBSERVED` (`src-002`) | not represented in supplied corpus (`src-003`) |
| Social demonstration / implementation story | not represented in supplied corpus (`src-001`, `src-004`) | not represented in captured corpus (`src-002`; community uncaptured) | `OBSERVED` (`src-003`) |

### Gap observations

- `gap-1` — **OBSERVED WITHIN CORPUS:** each public excerpt supplies a different leading theme; none of the three leading themes appears in another competitor's supplied public excerpt (`src-001`, `src-002`, `src-003`).
- `gap-2` — **OBSERVED WITHIN CORPUS:** each competitor is represented by a different public surface, leaving no like-for-like cross-surface comparison (`src-001`, `src-002`, `src-003`).
- `gap-3` — **INDICATES:** enterprise support is an uncorroborated client-reported Northstar theme absent from the supplied public excerpts (`src-001`, `src-002`, `src-003`, `src-004`).
- `gap-4` — **CANNOT_BE_DETERMINED FROM CAPTURED CORPUS:** Common Ground's authenticated community may contain formats or themes absent from the public-blog excerpt, but it was not accessed (`src-002`; uncaptured source record).

The gaps describe evidence coverage only. They do not imply whitespace attractiveness, a publishing opportunity, or a preferred strategy.

## F. Tension register

### Northstar: public promise versus client-reported win explanation

- Public side — **OBSERVED:** speed and self-service are the primary value in the supplied site excerpt (`src-001`).
- Client side — **INDICATES:** sales believes enterprise support mainly explains wins (`src-004`).
- Reconciliation — **CANNOT_BE_DETERMINED_FROM_CORPUS:** the sources may conflict, describe different funnel stages, describe compatible parts of one offer, or reflect an inaccurate sales belief (`src-001`, `src-004`).

The brief does not privilege either side.

## G. Uncertainty register

| Unknown | Certainty label | Why it remains unknown |
| --- | --- | --- |
| Audience reception of each message | `CANNOT_BE_DETERMINED_FROM_CORPUS` | No direct audience evidence or engagement context. |
| Market share or relative commercial performance | `CANNOT_BE_DETERMINED_FROM_CORPUS` | No market or financial evidence. |
| Internal strategy and intent | `CANNOT_BE_DETERMINED_FROM_CORPUS` | External language cannot prove internal intent. |
| Causal effect of themes or formats | `CANNOT_BE_DETERMINED_FROM_CORPUS` | No experiment, longitudinal comparison, or outcome data. |
| Full Common Ground content mix | `CANNOT_BE_DETERMINED_FROM_CORPUS` | Authenticated community was not captured. |
| Completeness after `2026-08-31` | `CANNOT_BE_DETERMINED_FROM_CORPUS` | The reference date ends the permitted evidence window. |

## H. Competitive brief for human consideration

The evidence depicts three different public communication jobs: Northstar states an outcome around speed and self-service (`OBSERVED`, `src-001`); Common Ground explains access to collaboration and specialists (`OBSERVED`, `src-002`); Fieldwork shows workflows and implementation stories (`OBSERVED`, `src-003`). The only claimed buying explanation—Northstar wins mainly on enterprise support—is client-supplied and therefore remains `INDICATES` (`src-004`).

The most decision-relevant limitation is comparability: each public source comes from a different surface, each competitor has only one supplied public excerpt, and Common Ground has an uncaptured authenticated surface. Thus, differences may reflect source selection as much as competitor behavior (`CANNOT_BE_DETERMINED_FROM_CORPUS`, `src-001`, `src-002`, `src-003`). No positioning or editorial decision follows automatically from this evidence.

## I. Questions that would reduce uncertainty

1. Which dated public excerpts show whether the three observed themes recur on equivalent surfaces?
2. Which underlying win/loss records support or contradict `src-004`?
3. What authorized evidence, if any, can be captured from Common Ground's authenticated community without bypassing access controls?
4. Which sources state each competitor's offer and intended audience directly?
5. What audience or outcome evidence would permit reception or performance analysis?
