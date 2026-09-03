---
id: public-source-brand-assessment
version: "0.1.0-experimental"
scope: studio-method
applies_to_skills: [public-brand-audit]
applies_to_agents: [quality-reviewer]
status: methodology
# A Studio method is a methodology document — broader than a Skill.
# A Skill is a procedural framework an agent invokes.
# A Method is the conceptual model that justifies a Skill's steps,
# the discipline it must obey, and the limits it must respect.
# CRU1 is the first Studio method (W5 declared methods/ as
# not_yet_populated; this file is its first inhabitant).
---

# Public-Source Brand Assessment — methodology

## 1. Purpose

Provide the discipline a Studio agent must obey when producing a brand
audit of a *public subject* — an entity the operator has no privileged
access to and no contracted relationship with. The audit uses only what
the subject's own public surface makes available to any visitor.

This method is **methodology**, not a deliverable template. The deliverable
structure is in `studio/templates/brand-audit-report.template.md`. The
operational framework (Skill `public-brand-audit`) that invokes this method
is in `studio/skills/brand-assessment/SKILL.md` (the directory is the
realization; the Capability is `brand-assessment`).

The method is **client-agnostic**: it applies to any public subject in any
sector. It is **vertical-agnostic**: no Vertical owns it. It is
**engagement-mode-agnostic**: it is the upstream diagnostic layer that
downstream content strategy can use, but does not depend on downstream
content strategy existing.

## 2. Evidence discipline (the only hard rule)

The audit is built on five categories of statement. The agent must keep
them strictly separate in the deliverable:

| Category | Definition | Example form |
|---|---|---|
| **Source** | A single named public artifact, with capture date. | "Source: `https://example.com/about` captured 2026-09-01." |
| **Observation** | A fact the source actually contains, quoted or paraphrased with citation. | "OBSERVED: the About page states 'X' (`about`, 2026-09-01)." |
| **Interpretation** | An inference drawn from one or more observations. Marked as such. | "INTERPRETATION: the emphasis on X across three pages SUGGESTS Y." |
| **Annotation** | A meta-observation about the source's nature (e.g. who wrote it, when, in what role). | "ANNOTATION: the About page is authored by the company, in first person." |
| **Decision** | A choice the human operator makes, not the audit's. | *Not produced by the audit. The audit surfaces; the human decides.* |

The audit must not produce `Decision` records. The deliverable can
*raise* decision questions; the audit does not answer them.

## 3. The four uncertainty levels

Every interpretive claim must carry one of these tags, visible to the
reader:

1. `OBSERVED` — the source directly states this. Citation required.
2. `SUGGESTS` — a pattern across ≥2 sources points this way.
3. `INDICATES` — consistent with the broader context but not proven.
4. `CANNOT_BE_DETERMINED_FROM_PUBLIC_SOURCES` — the audit cannot answer
   this. Listed in the deliverable's "Uncertainties" section, not
   silently omitted.

The audit must never upgrade an uncertainty level silently. A claim that
started as `SUGGESTS` and is later corroborated becomes `OBSERVED` only
if the corroborating source directly states the claim; otherwise the
audit remains at `SUGGESTS`.

## 4. Analysis dimensions

A complete public brand audit examines the subject across ten
dimensions. The audit's deliverable has one section per dimension (see
the deliverable template). The dimensions are:

1. **Brand identity** — the self-declared name, tagline, and self-positioning.
2. **Positioning** — how the subject positions itself relative to the
   market, including stated and observable differentiators.
3. **Value proposition** — the value offered to each visible audience segment.
4. **Audience signals** — whom the subject addresses, inferred from
   language, channels, and content.
5. **Messaging architecture** — the recurring themes, claims, and proof points.
6. **Voice and tone** — register, formality, point of view, lexical choices.
7. **Visual consistency** — color, typography, imagery style across surfaces.
8. **Channel coherence** — does each channel play to its medium and to
   the others' content, or are channels disjointed.
9. **Differentiation** — what is uniquely claimed, what is generic across
   the sector.
10. **Evidence quality itself** — how well-supported the subject's own
    claims are in public sources (testimonials, case studies, third-party
    coverage). A weak evidentiary base is itself a finding.

## 5. What the audit must NOT infer

- The audit must not infer internal decisions, motivations, strategy
  intent, or organizational structure beyond what public sources state.
- The audit must not infer financial performance from public surface
  evidence; if the subject publishes numbers, those are observations; if
  not, the audit reports "no public financial disclosure" and stops.
- The audit must not infer causation from correlation. If a claim
  appears repeatedly, that is a frequency observation. It does not
  explain *why*.
- The audit must not infer audience reception. Public posts and
  channels are *what the subject publishes*, not *what the audience
  responds to*. Reception claims require the subject's own analytics
  disclosure or third-party measurement, both of which are typically
  absent from public sources and therefore `CANNOT_BE_DETERMINED`.
- The audit must not extrapolate beyond the captured snapshot. A
  pattern observed in sources captured 2026-09-01 is a 2026-09-01
  pattern, not a permanent trait.

## 6. Source quality rules

Every source must include:

- The URL (or, for non-URL sources, the access path).
- The capture date (the date the operator's tooling retrieved the page).
- A note of any access barrier encountered (paywall, geo-restriction,
  login wall — and the audit must not bypass these).

Sources that fail to load at capture time are listed in "Uncertainties",
not silently dropped.

The agent must not include:

- Social-media posts requiring login to view (unless the subject's
  channel is itself the post, in which case the agent captures the
  publicly visible part).
- Content behind a paywall that the agent did not have access to.
- Third-party data the operator is not licensed to access.

## 7. Output discipline

- The audit produces **observations, interpretations, and questions** —
  not recommendations. The deliverable may list "opportunities" only as
  *observed gaps* (e.g. "the subject publishes no English-language
  About page; English-speaking visitors receive the Portuguese
  version"), not as "the subject should do X."
- The audit's conclusion is a *synthesis of what the public surface
  reveals*, not a judgment of whether the strategy is good. Quality
  judgments about the subject's strategy are decisions the human
  operator makes.
- The audit's "Next questions" section is forward-looking and
  observational: "what public information, if added, would change the
  audit's conclusions" — not "what the subject should do next."

## 8. Standard binding

The method is bound by the three universal Studio standards:

- `evidence-before-assertion` — every interpretive claim is sourced.
- `context-grounded` — every reference to brand/positioning/voice
  cites the captured source.
- `human-checkpoint-always` — the deliverable's `state: draft` cannot
  become `approved` without an explicit human checkpoint. The audit's
  *Review* record and *QA* record are required before approval, per
  PO5 closure.

## 9. What this method does NOT cover

- A private, credentialed, or contracted brand audit (those have
  access to internal data this method does not assume).
- A financial or operational audit.
- A competitive analysis that requires non-public data on competitors.
- Real-time or continuous monitoring (this method produces a
  point-in-time audit, with a single capture date).
- Subjective brand equity scoring (this method produces observations
  and patterns, not numerical scores).
