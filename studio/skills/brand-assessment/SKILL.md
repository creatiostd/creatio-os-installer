---
# SKILL frontmatter — semantic distinctions preserved against PO3.
#
# `id` is the SKILL id (the procedural framework). A Skill is one
# realization of a Capability. The Capability is the named competence;
# the Skill is the procedure that performs it.
#
# `realizes_capability` names the Capability this Skill realizes.
# The Capability id must equal the directory name in which this
# SKILL.md lives (PO3 reads the directory name as the Capability id
# via `studio/MANIFEST.yaml` `capability_families.skills.files`).
# See `src/product-operations/capabilityModel.js` and
# `src/product-operations/capabilityRegistry.js`.
#
# `applies_to_method` names the Method (Studio-level discipline)
# the Skill conforms to. The Method is distinct from both the
# Capability (named competence) and the Skill (procedure).
id: public-brand-audit
realizes_capability: brand-assessment
applies_to_method: public-source-brand-assessment
version: "0.1.0-experimental"
purpose: >
  Produzir um relatório de auditoria de marca baseado exclusivamente em fontes
  públicas, sem acesso privilegiado, sem contrato, sem dados internos, sem
  métricas proprietárias. A auditoria observa o que o sujeito torna público
  e interpreta o que essas observações sugerem — não decide nem recomenda.
  Aplicável a qualquer sujeito público (empresa, organização, marca pessoal,
  projeto), em qualquer setor. Cliente-agnóstico, vertical-agnóstico,
  engagement-mode-agnóstico.
applies_to_agents: [quality-reviewer]
enforced_by_standards: [evidence-before-assertion, context-grounded, human-checkpoint-always]
deliverable_kind: brand-audit-report
deliverable_template: studio/templates/brand-audit-report.template.md
input_kind: public-source-corpus
source: "studio:skills/brand-assessment"   # realization directory; auth source is the Skill
# Concrete Vertical binding (state-machine ref, write location, output path)
# is OWNED by the consuming Vertical — see W6 bindings layer. Studio
# does not encode any specific Vertical's state machine, run, or path.
# This skill is invoked under the operational binding mode
# DIRECT_CAPABILITIES (PO3 §OperationalBinding); no Vertical is required
# to use it.
---

# Public Brand Audit — Skill operational framework

This file is the realization of the Capability `brand-assessment`
(see frontmatter `realizes_capability`). The Capability is the
named competence (assessment of a brand by reading its public
surface); this Skill is the procedural framework that performs
the public-source variant. A future Skill (e.g. an internal-
source brand audit) could be a different realization of the same
Capability. PO3 reads the directory name `brand-assessment` as
the Capability id; the Skill id is the frontmatter `id`.

## 1. When to invoke

Invoke this skill when a Work of kind `audit-report` (PO4 `deliverable.type`)
is opened, the Work is in `DIRECT_CAPABILITIES` mode (PO3
`operationalBinding.mode`), and the audit's scope is *public-only* —
no internal data, no credentials, no contracted relationship with the
audited subject.

If any of these conditions is not met, this skill is not the right
choice; the operator must select a different skill or a different
engagement mode.

## 2. Inputs (Work's INPUT / EVIDENCE Requirements, PO2 closed kinds)

The Work's Requirement Set, when binding this skill, must include:

- `INPUT` (source: `WORK`) — the audit reference date (a single ISO date).
  The audit's observations are valid for that date, not in general.
- `INPUT` (source: `WORK`) — the audit scope statement (a short prose
  paragraph naming the subject, the surfaces in scope, and the surfaces
  explicitly out of scope).
- `INPUT` (source: `WORK`) — the audit objective (one or two sentences;
  the *why* this audit is being done, not the *what* to find).
- `EVIDENCE` (source: `WORK` or `CALLER`) — the public-source corpus:
  a directory or list of captured public sources, each with URL, capture
  date, and access note. The corpus must already exist when the skill
  runs; the skill does not crawl, browse, or capture sources itself.

The Work must not include `CONTEXT` requirements pointing at canonical
`brand/`, `strategy/`, `design-system/` files. The audited subject is
not a Creatio client; the 15 canonical context templates are for the
*Creatio client*, not the audited subject. If the operator has filled
the audited subject's context into the canonical 15 templates of a
Creatio client instance, that is a misuse: the audit is *not* a
client's own brand audit; it is a *third-party* audit of a public
subject, and the audited subject's identity must not be conflated with
the Creatio client's.

The Work must not include `INSTALLED_PACKAGE` requirements pointing at
a Vertical. This skill is invoked under `DIRECT_CAPABILITIES`, not
under a Vertical's auto-resolved binding. CRU1 prep does **not**
introduce any Vertical — neither for the Capability `brand-assessment`
nor for this Skill `public-brand-audit`.

## 3. Framework operacional

1. **Read the Work's Requirement Set.** Verify all four inputs above
   are present. If any is missing, return an `OPERATIONAL_BINDING_*`
   closed error (per PO3); the operator must fix the Requirement Set.
2. **Read the public-source corpus.** For each source, note URL,
   capture date, and access note. Sources that fail to load are
   recorded in the deliverable's "Uncertainties" section, not silently
   dropped.
3. **Read the methodology.** This skill's `applies_to_method` points
   to `public-source-brand-assessment`. Read that file before any
   interpretive claim. Its five evidence categories and four
   uncertainty levels are binding on this skill's output.
4. **Produce observations.** For each dimension in
   `public-source-brand-assessment §4`, write observations directly
   from sources. Every observation must carry a citation
   (`Source: <url>, captured <date>`). No observation without a source.
5. **Produce interpretations.** For each observation, optionally draw
   an interpretation, marked with the four-level uncertainty tag
   (`OBSERVED` / `SUGGESTS` / `INDICATES` /
   `CANNOT_BE_DETERMINED_FROM_PUBLIC_SOURCES`). An interpretation
   without an uncertainty tag is invalid; QA will reject it.
6. **Produce strategic findings.** Patterns across observations
   across dimensions. Each finding must cite ≥2 sources (a
   `SUGGESTS`-grade claim).
7. **Produce strengths and tensions.** Strengths = consistent patterns
   the subject maintains across surfaces. Tensions = contradictions
   between surfaces (e.g. "About" page claims X, product page
   description claims not-X).
8. **Produce opportunities.** *Only as observed gaps.* "The subject
   publishes no English About page" is a gap observation, not a
   recommendation.
9. **Produce uncertainties.** The list of what could not be
   determined from public sources, with the reason (no source,
   paywall, login wall, contradiction between sources).
10. **Produce conclusion.** A synthesis of what the public surface
    reveals. *Not* a judgment, *not* a recommendation.
11. **Produce next questions.** What additional public information, if
    captured, would change the audit's conclusions. *Not* what the
    subject should do.
12. **Write the deliverable.** The deliverable's structure is
    `studio/templates/brand-audit-report.template.md`. Its
    `state: draft` is required.

## 4. Output

The output is a `deliverable.type: 'audit-report'` record (PO4
`deliverableModel`). Its `content` is the brand-audit-report payload,
populated per the deliverable template. The deliverable's file path
and write semantics are defined by PO4 (`createDeliverable`); the
Studio skill is concerned only with the *content* of the record, not
its storage location.

The deliverable is `state: draft` when first written. The audit
workflow then proceeds to:

- Review (PO5 `reviewModel`) — human judgment against the review
  criteria in `studio/standards/brand-audit-review-criteria.md`.
- QA (PO5 `qaModel`) — deterministic checks against the criteria in
  `studio/qa/brand-audit-qa-criteria.md`.
- Approval checkpoint — `state: approved` requires an explicit human
  approval (Studio standard `human-checkpoint-always`).

## 5. Quality gates

The skill is bound by the three universal Studio standards:

- `evidence-before-assertion` — every interpretive claim is sourced.
- `context-grounded` — every reference to a source's content cites
  the captured source, not generic knowledge.
- `human-checkpoint-always` — the deliverable's `state: draft`
  cannot become `state: approved` without a human checkpoint.

A skill invocation that fails any of these gates is invalid; the
operator must revise the deliverable and re-submit.

## 6. What this skill does NOT do

- It does not crawl or browse. The corpus is provided.
- It does not collect metrics (page views, follower counts, engagement
  rates). Public counters are observations of what the subject
  publishes; deeper metrics are not in scope.
- It does not compare the subject to a competitor unless the
  competitor is also in the public-source corpus and the comparison is
  declared in the audit's scope statement.
- It does not produce a numerical brand-equity score.
- It does not decide for the operator. The audit surfaces; the
  operator decides.

## 7. Composition with other Skills

This skill is **upstream** of `content-strategy-formulation`,
`creative-direction`, and `multichannel-adaptation`. A later Work can
read a `state: approved` brand-audit-report as INPUT to a content
strategy Work. This skill does not invoke those skills; it only
produces the input they may consume.
