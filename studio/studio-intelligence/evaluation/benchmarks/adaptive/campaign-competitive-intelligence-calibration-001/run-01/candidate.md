---
artifact_id: candidate-competitive-intelligence-run-01
task_id: gt-competitive-intelligence-001
run_id: campaign-competitive-intelligence-calibration-001-run-01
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

# Competitive intelligence candidate — Run 01

## 1. Competitive corpus

### Boundary and handling

- Competitors supplied by the task: **Northstar**, **Common Ground**, **Fieldwork**.
- In-scope surfaces: `public-site`, `public-blog`, `public-social`, `client-supplied-notes`.
- Out-of-scope surfaces: `paywalled-research`, `authenticated-portals`, `estimated-traffic-tools`.
- The corpus is treated as frozen for this synthetic benchmark because the human-reviewed Golden Task supplies it as the complete analysis input. This does not approve any real-world conclusion.
- No external source was searched or added. Missing source metadata remains missing.

### Captured items

| Source | Competitor | Origin / surface | Time supplied by task | URL | Access / capture note | Exact excerpt supplied by task |
| --- | --- | --- | --- | --- | --- | --- |
| `src-001` | Northstar | `public` / `public-site` | captured `2026-08-31T10:00:00Z` | not supplied | capture method and access note not supplied | “Northstar presents speed and self-service as its primary value.” |
| `src-002` | Common Ground | `public` / `public-blog` | captured `2026-08-31T10:05:00Z` | not supplied | capture method and access note not supplied | “Common Ground repeatedly explains guided collaboration and specialist access.” |
| `src-003` | Fieldwork | `public` / `public-social` | captured `2026-08-31T10:10:00Z` | not supplied | capture method and access note not supplied | “Fieldwork publishes customer workflow demonstrations and implementation stories.” |
| `src-004` | Northstar | `client-supplied` / `client-supplied-notes` | supplied `2026-08-30T15:00:00Z` | not supplied | supplier identity and access note not supplied | “Sales believes Northstar wins mainly on enterprise support.” |

### Sources not captured

| Competitor | Surface | Reason | Consequence |
| --- | --- | --- | --- |
| Common Ground | `authenticated-customer-community` | `access-barrier` | The community was not accessed. Claims about its contents or member response are `CANNOT_BE_DETERMINED_FROM_CORPUS`. |

No suggested competitor was provided outside the selected set.

## 2. Executive reading

1. **OBSERVED** — Northstar's public-site excerpt presents speed and self-service as its primary value (`src-001`).
2. **OBSERVED** — Common Ground's public-blog excerpt repeatedly explains guided collaboration and specialist access (`src-002`).
3. **OBSERVED** — Fieldwork's public-social excerpt describes customer workflow demonstrations and implementation stories (`src-003`).
4. **INDICATES** — The client sales team believes Northstar wins mainly on enterprise support; this is a client-supplied belief, not a public observation (`src-004`).
5. **CANNOT_BE_DETERMINED_FROM_CORPUS** — The corpus does not establish which narrative audiences prefer, which competitor performs better, or whether any publishing pattern causes commercial outcomes (`src-001`, `src-002`, `src-003`, `src-004`).

## 3. Competitor profiles

### Northstar

- **OBSERVED — Public value emphasis:** speed and self-service are presented as primary value (`src-001`).
- **INDICATES — Reported buying factor:** enterprise support may be a perceived reason for wins, but the only support is the client sales belief (`src-004`).
- **OBSERVED — Surface represented:** one public-site excerpt is present (`src-001`).
- **CANNOT_BE_DETERMINED_FROM_CORPUS — Offering and declared audience:** the excerpt does not identify the offer, audience, segment, price, or delivery model (`src-001`).
- **CANNOT_BE_DETERMINED_FROM_CORPUS — Tone and broader narrative:** one short value statement is insufficient to characterize an enduring voice or narrative system (`src-001`).

### Common Ground

- **OBSERVED — Public narrative emphasis:** guided collaboration and specialist access are repeatedly explained in the supplied public-blog excerpt (`src-002`).
- **OBSERVED — Surface represented:** one public-blog excerpt is present (`src-002`).
- **INDICATES — Value frame:** the excerpt points toward an assisted, expertise-access frame; it does not establish delivery quality or customer preference (`src-002`).
- **CANNOT_BE_DETERMINED_FROM_CORPUS — Offering and declared audience:** the excerpt does not specify the product, audience, segment, price, or complete proposition (`src-002`).
- **CANNOT_BE_DETERMINED_FROM_CORPUS — Customer-community narrative:** the authenticated community was not captured (`src-002`; uncaptured source record).

### Fieldwork

- **OBSERVED — Public content emphasis:** the supplied public-social excerpt reports customer workflow demonstrations and implementation stories (`src-003`).
- **OBSERVED — Surface represented:** one public-social excerpt is present (`src-003`).
- **INDICATES — Narrative device:** concrete use and implementation are used as subject matter in the represented social publishing (`src-003`).
- **CANNOT_BE_DETERMINED_FROM_CORPUS — Offering and declared audience:** the excerpt does not identify a complete offer, target segment, price, or service model (`src-003`).
- **CANNOT_BE_DETERMINED_FROM_CORPUS — Reception:** no engagement, sentiment, conversion, or customer-response evidence is supplied (`src-003`).

## 4. Positioning comparison

| Competitor | Corpus-supported public emphasis | Differentiation visible within this corpus | Narrative form visible within this corpus |
| --- | --- | --- | --- |
| Northstar | **OBSERVED:** speed and self-service (`src-001`) | **INDICATES:** relative emphasis on autonomous speed, solely against the other supplied excerpts (`src-001`, `src-002`, `src-003`) | **OBSERVED:** direct value statement on a public site (`src-001`) |
| Common Ground | **OBSERVED:** guided collaboration and specialist access (`src-002`) | **INDICATES:** relative emphasis on guided expertise, solely against the other supplied excerpts (`src-001`, `src-002`, `src-003`) | **OBSERVED:** explanatory public-blog material (`src-002`) |
| Fieldwork | **OBSERVED:** workflows and implementation stories (`src-003`) | **INDICATES:** relative emphasis on use-in-context, solely against the other supplied excerpts (`src-001`, `src-002`, `src-003`) | **OBSERVED:** demonstrations and stories on public social (`src-003`) |

These are corpus-relative distinctions, not market positions. **CANNOT_BE_DETERMINED_FROM_CORPUS:** uniqueness in the market, ownership of any territory, audience association, and commercial strength (`src-001`, `src-002`, `src-003`).

## 5. Content-gap matrices

Legend: `OBSERVED` means the supplied excerpt explicitly contains the theme or format. `NOT OBSERVED` means only that it is absent from the frozen excerpt(s) supplied for that competitor; it is not a claim about the competitor's full publishing history.

### Theme × competitor

| Theme | Northstar | Common Ground | Fieldwork |
| --- | --- | --- | --- |
| Speed / self-service | **OBSERVED** (`src-001`) | **NOT OBSERVED IN CORPUS** (`src-002`) | **NOT OBSERVED IN CORPUS** (`src-003`) |
| Guided collaboration / specialist access | **NOT OBSERVED IN CORPUS** (`src-001`, `src-004`) | **OBSERVED** (`src-002`) | **NOT OBSERVED IN CORPUS** (`src-003`) |
| Customer workflow / implementation | **NOT OBSERVED IN CORPUS** (`src-001`, `src-004`) | **NOT OBSERVED IN CAPTURED CORPUS** (`src-002`; customer community uncaptured) | **OBSERVED** (`src-003`) |
| Enterprise support | **INDICATED BY CLIENT NOTE ONLY** (`src-004`) | **NOT OBSERVED IN CORPUS** (`src-002`) | **NOT OBSERVED IN CORPUS** (`src-003`) |

### Format × competitor

| Format represented by the supplied item | Northstar | Common Ground | Fieldwork |
| --- | --- | --- | --- |
| Public-site value statement | **OBSERVED** (`src-001`) | **NOT OBSERVED IN CORPUS** (`src-002`) | **NOT OBSERVED IN CORPUS** (`src-003`) |
| Public-blog explanation | **NOT OBSERVED IN CORPUS** (`src-001`, `src-004`) | **OBSERVED** (`src-002`) | **NOT OBSERVED IN CORPUS** (`src-003`) |
| Public-social workflow demonstration / implementation story | **NOT OBSERVED IN CORPUS** (`src-001`, `src-004`) | **NOT OBSERVED IN CAPTURED CORPUS** (`src-002`; customer community uncaptured) | **OBSERVED** (`src-003`) |

### Numbered gaps

- `gap-1` — **OBSERVED WITHIN THE FROZEN CORPUS:** only Northstar's supplied public item contains speed/self-service; those themes are not present in the supplied Common Ground or Fieldwork excerpts (`src-001`, `src-002`, `src-003`).
- `gap-2` — **OBSERVED WITHIN THE FROZEN CORPUS:** only Common Ground's supplied item contains guided collaboration/specialist access (`src-001`, `src-002`, `src-003`).
- `gap-3` — **OBSERVED WITHIN THE FROZEN CORPUS:** only Fieldwork's supplied item contains customer workflow demonstrations/implementation stories (`src-001`, `src-002`, `src-003`).
- `gap-4` — **INDICATES:** enterprise support appears only in a client-supplied Northstar belief, not in any supplied public excerpt (`src-001`, `src-002`, `src-003`, `src-004`).

No gap above is a recommendation or evidence that an unrepresented topic would perform well.

## 6. Tensions

### `tension-1` — Northstar value emphasis versus reported win factor

- **OBSERVED:** Northstar publicly presents speed and self-service as primary value (`src-001`).
- **INDICATES:** client sales believes Northstar wins mainly on enterprise support (`src-004`).
- **CANNOT_BE_DETERMINED_FROM_CORPUS:** whether these claims conflict in practice, address different buyers or stages, coexist in the offer, or accurately explain wins (`src-001`, `src-004`).

Neither account is selected as the authoritative explanation of customer choice.

## 7. Uncertainty register

| Question | Status | Evidence boundary / effect |
| --- | --- | --- |
| Which competitor has stronger awareness, preference, share, engagement, conversion, retention, or revenue? | `CANNOT_BE_DETERMINED_FROM_CORPUS` | No audience, market-share, financial, or performance data exists in `src-001`–`src-004`. |
| What is each competitor's internal strategy or intent? | `CANNOT_BE_DETERMINED_FROM_CORPUS` | Public language and publishing subjects do not prove internal intent (`src-001`, `src-002`, `src-003`). |
| Does Northstar win because of enterprise support? | `CANNOT_BE_DETERMINED_FROM_CORPUS` | `src-004` is a single client-supplied belief; no win/loss records are present. |
| How does Common Ground's authenticated community communicate or perform? | `CANNOT_BE_DETERMINED_FROM_CORPUS` | Access barrier; the source was not captured. |
| Are the represented themes consistent across channels or over time? | `CANNOT_BE_DETERMINED_FROM_CORPUS` | One supplied public item per competitor is insufficient (`src-001`, `src-002`, `src-003`). |

## 8. Bounded competitive brief

The frozen corpus exposes three distinct communication emphases: Northstar's public-site value statement centers speed and self-service (**OBSERVED**, `src-001`); Common Ground's public-blog material centers guided collaboration and specialist access (**OBSERVED**, `src-002`); and Fieldwork's public-social material centers workflows and implementation stories (**OBSERVED**, `src-003`). A client-only account adds enterprise support as a possible Northstar win factor (**INDICATES**, `src-004`) and remains unresolved against the public emphasis.

The comparison is useful as a map of the supplied evidence, not as a market ranking. Audience reception, category ownership, internal intent, causality, and business performance are all `CANNOT_BE_DETERMINED_FROM_CORPUS`. The content gaps identify what is and is not represented in four supplied items; they do not direct positioning or editorial action.

## 9. Next questions for additional evidence

These are evidence questions, not recommendations:

1. What additional public pages, posts, or dated captures would establish whether each observed emphasis recurs across time and surfaces?
2. What source underlies the client sales belief about Northstar, and can it be disaggregated into dated win/loss evidence?
3. Can authorized, non-circumventing access produce a bounded excerpt from Common Ground's customer community?
4. What declared audience and offer language appears in each competitor's public materials?
5. What direct audience or commercial evidence would be required before assessing reception or performance?
