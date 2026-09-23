---
id: strategic-brand-development
version: "0.2.0-experimental"
scope: studio-method
applies_to_skills: [brand-strategy-formulation]
applies_to_agents: [brand-strategist]
status: methodology
changelog:
  - version: "0.2.0-experimental"
    date: "2026-09-23"
    change: >
      Evidence from the client is now a `stone` recorded in the
      `client-input-register` (Method `client-input-discipline`) instead
      of any operator-supplied input. Client directives are binding
      constraints and client opinions are never evidence.
    issue: "stone-opinion two-views design spec (docs/superpowers/specs/2026-09-23-stone-opinion-two-views-design.md)"
# A Studio method is a methodology document — broader than a Skill.
# A Skill is a procedural framework an agent invokes.
# A Method is the conceptual model that justifies a Skill's steps,
# the discipline it must obey, and the limits it must respect.
# This is the second Studio method (see
# `studio/methods/public-source-brand-assessment.md` for the first).
---

# Strategic Brand Development — methodology

## 1. Purpose

Provide the discipline a Studio agent must obey when formulating a brand
strategy proposal — strategic diagnosis, audience priority, differentiation,
value proposition, positioning, and messaging/voice implications — from
approved canonical Context and, optionally, approved upstream evidence
(e.g. a `brand-audit-report`).

This method is **methodology**, not a deliverable template. The deliverable
structure belongs to the Vertical-owned contract that consumes this method's
Skill (see `verticals/branding/contracts/brand-strategy-proposal.contract.md`).
The operational framework (Skill `brand-strategy-formulation`) that invokes
this method is in `studio/skills/brand-strategy-formulation/SKILL.md` (the
directory is the realization; the Capability is `brand-strategy-formulation`).

The method is **client-agnostic**: it applies to any brand, in any sector,
regardless of how much or how little canonical Context already exists. It is
**vertical-agnostic at the Studio layer**: this method does not encode any
specific Vertical's paths, state machine, or run mechanics; it is usable by
any Vertical that binds the Capability `brand-strategy-formulation` — the
Vertical `branding` is its first realization, not its owner.

## 2. Evidence discipline (the only hard rule)

The formulation is built on five categories of statement. The agent must
keep them strictly separate in the proposal:

| Category | Definition | Example form |
|---|---|---|
| **Evidence / Observation** | A direct reading from approved Context, an approved `brand-audit-report`, or a `stone` from the `client-input-register`. | "OBSERVED: `brand/positioning.md` (approved) states X." |
| **Interpretation** | An inference drawn from one or more evidence items. Marked as such. | "INTERPRETATION: the combination of X and Y SUGGESTS a tension between..." |
| **Assumption** | A premise the formulation needs but that is not supported by available evidence. | "ASSUMPTION: absent audience research, the formulation assumes segment Z remains the priority audience." |
| **Strategic decision (proposed)** | The direction the formulation is proposing — value proposition, positioning, audience priority, differentiation. Not final. | "PROPOSED: position around X." |
| **Human decision (final)** | The explicit human checkpoint outcome. | *Not produced by this method. The formulation proposes; the human decides.* |

A client `diretriz` is a binding constraint, not evidence; a client `opinion` is never evidence.

The formulation must not produce `Human decision` records. It may *raise*
unresolved decisions; it does not resolve them without an explicit human
checkpoint.

## 3. Gaps and unresolved decisions

- When a canonical Context document (`brand/context.md`, `brand/audience.md`,
  `brand/positioning.md`, `brand/messaging.md`, `brand/voice.md`) is absent
  or not yet `state: approved`, the formulation states this gap explicitly
  in the proposal. It never fills the gap with invented content.
- When the formulation identifies more than one strategically plausible
  direction and available evidence is insufficient to choose between them,
  it records an **unresolved decision** rather than picking arbitrarily for
  the sake of a tidier proposal.

## 4. Analysis dimensions

A complete brand strategy formulation examines the following dimensions.
Each claim within a dimension must be traceable to evidence, interpretation,
or an explicitly marked assumption:

1. **Strategic diagnosis** — what the brand is today, per approved Context
   and available evidence, and what tensions or gaps that evidence reveals.
2. **Audience priority** — which audience segment(s) the strategy
   prioritizes, and the evidence-grounded reasoning for that priority.
3. **Differentiation** — what distinguishes the brand, grounded in evidence
   or Context, not a generic category claim unsupported by either.
4. **Strategic value / value proposition** — the value the brand offers the
   prioritized audience.
5. **Positioning proposal** — the central strategic decision (proposed) this
   method produces, synthesizing dimensions 1–4.
6. **Messaging implications** — what the proposed positioning implies for
   `brand/messaging.md`, expressed as implications, not a rewrite of that
   document.
7. **Voice implications** — what the proposed positioning implies for
   `brand/voice.md`, expressed as implications, not a rewrite of that
   document.

## 5. What the formulation must NOT infer

- The formulation must not fabricate client facts, market data, or research
  findings that are not present in approved Context, an approved
  `brand-audit-report`, or explicit Work input.
- The formulation must not treat an assumption as evidence, and must not
  upgrade an interpretation to evidence without a new corroborating source.
- The formulation must not resolve an unresolved decision on its own merely
  for the sake of producing a single answer; it records the decision as
  unresolved and defers to the human checkpoint.
- The formulation must not exceed the uncertainty level a `brand-audit-report`
  assigned its own findings (per `public-source-brand-assessment.md` §3):
  a finding the audit marked `SUGGESTS` is cited here as `SUGGESTS`, never
  silently promoted to fact.

## 6. Context and evidence sourcing rules

- Every reference to canonical Context cites the specific approved document
  and, where relevant, its version — never a paraphrase presented as if it
  were the document itself.
- Absent or non-approved Context documents are declared as gaps in the
  proposal, never silently skipped or invented.
- An approved `brand-audit-report`, when used, is cited as an upstream,
  **optional** source — never as a precondition for the formulation to
  proceed.
- Client inputs are classified per `client-input-discipline.md` before
  they are used: only a `stone` is cited as evidence.

## 7. Output discipline

- The formulation produces a draft `brand-strategy-proposal` — a candidate
  direction, never a final decision.
- It never mutates canonical Context (`brand/*.md`) directly.
- It never self-approves. The proposal's approval requires PO5 Review, PO5
  QA, and an explicit human checkpoint, exactly as for any Studio
  deliverable.
- An approved proposal is only **eligible** for canonical Context promotion.
  Promotion itself is a separate governance act, with its own decision and
  approval, never an automatic effect of this formulation's approval.

## 8. Standard binding

The method is bound by the three universal Studio standards:

- `evidence-before-assertion` — every diagnostic claim and every
  interpretation cites the evidence that supports it; assumptions are
  marked as such, never blended with fact.
- `context-grounded` — every reference to the client's brand cites the
  specific approved Context document; an absent or unapproved document is
  declared openly, never papered over with generic content.
- `human-checkpoint-always` — the proposal does not advance from
  `draft`/`proposed` to `approved` without an explicit human checkpoint.

## 9. What this method does NOT cover

- Recurring content operations (themes, creative briefs, channel pieces) —
  those remain served by `content-strategy-formulation`, `creative-direction`,
  and `multichannel-adaptation`.
- Public-source brand assessment/audit methodology — that discipline is
  `public-source-brand-assessment.md`, invoked by the separate Skill
  `public-brand-audit`, and is consumed here only as optional upstream
  evidence, never as a prerequisite.
- Canonical Context promotion mechanics themselves — this method produces
  proposals eligible for promotion; it does not define how promotion works.
- Client-specific playbooks or sector-specific strategic models — this
  method is client-agnostic and sector-agnostic.
