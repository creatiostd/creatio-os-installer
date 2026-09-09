---
id: operator-presentation-mode
version: "0.1.0-ows1"
scope: studio-standard
status: draft
binding: DIRECT_CAPABILITIES
layer: studio
client_agnostic: true
tool_agnostic: true
case_agnostic: true
vertical: NONE
vertical_binding: NONE
second_authority_created: NO
architecture_change: NO
---

# Studio Standard — Operator Presentation Mode (OWS1)

Purpose: define reusable presentation responsibility with three progressive
modes (OPERATOR, DETAIL, AUDIT) and progressive disclosure. Changes
presentation only; does NOT alter lifecycle, governance, provenance,
Review, QA, approval semantics, or canonical promotion.

Scope: Studio-only (methodology layer). Does NOT expand core, adapter,
vertical, product distribution, or client workspace. Does NOT resolve F5
(visual materialization). Does NOT implement F6 (installer), F7 (workspace
tree), Intelligence Loop (OWS3), or new CLI.

Architecture boundary (preserved): Studio standard / operator interaction
protocol. No second authority created. No abstract interaction layer
beyond this standard.
---

# 1. Modes (presentation only)

Three modes, progressive disclosure (NOT automatic dump):

- OPERATOR (default): for everyday human work. Surfaces status,
  done-items (max 5 bullets when applicable), real result/reference,
  what is needed from human, next step (1 line). No internal noise by
  default.
- DETAIL (on-demand only): capabilities used; relevant context/evidence;
  provenance; Review; QA; Learning; operational relationships.
- AUDIT (explicit request / validation protocol only): Git; commits;
  authorization; promotion; lifecycle; internal paths; contracts;
  architecture boundaries; test evidence; machine-state reconciliation.

Required behavior: OPERATOR remains default. DETAIL/AUDIT are
revealed when requested or operationally necessary, never dumped
automatically. Internal tracking continues unchanged.

# 2. Internal language translation (OPERATOR mode only)

When internal terminology is relevant operationally, present in
operational/human-friendly form. Technical identifiers remain in
internal records.

Conceptual mapping (examples, not exhaustive):
- provenance / lineage → origin and relationship to references
- exploratory content → material still exploratory
- human visual inspection (D3) → needs your visual evaluation
- Creative Review → creative evaluation
- QA → technical verifications
- authorization / lifecycle / promotion → preserved internally; NOT
  surfaced in OPERATOR by default; available in AUDIT on request.

The operator is NOT required to know D1/D2/D3, lifecycle, canonical
promotion, records paths, or authorization internals for everyday work.

# 3. Human decision presentation

When a human checkpoint exists:

- Present the real object of the decision first (visual artifact when
  applicable; deliverable; proposal; reference).
- Provide minimal context and simple options.
- Accept natural language. System translates to internal enum/record
  only when the semantics are unambiguous.
- Never substitute automatic approval, promotion, or canonical claim.

# 4. Visual work priority

For visual work:

- Visual artifact first.
- Context second (minimal; operational, not technical noise).
- Decision/checkpoint third.

OWS1 does NOT resolve F5. It guarantees correct presentation of existing
material; real visual correction awaits user's real reference.

# 5. Operator output contract (recommended form, NOT mandatory report)

When a presentation is produced:

```
# <CLIENT> — <WORK>

## Onde estamos
<1 line>

## O que foi feito
<max 5 bullets>

## Resultado
<real material / clear reference>

## O que preciso de você
<one question or decision>

## Próximo passo
<1 line>
```

Rules: do NOT print empty sections. Do NOT produce a mandatory report
after every action. Prefer conciseness. Internal state is preserved
automatically; presentation selects from it.

# 6. Progressive disclosure rules

- Default output mode = OPERATOR.
- Escalation only on request or operational necessity:
  OPERATOR → DETAIL → AUDIT.
- DETAIL/AUDIT do NOT suppress internal records; they reveal them.
- No automatic decision substitution; no automatic promotion; no
  canonical claim made by presentation mode.

# 7. Traceability preservation (non-negotiable)

OPERATOR mode must NOT:
- delete technical records
- suppress required persistence
- alter lifecycle
- alter governance
- alter approvals
- alter Review/QA semantics
- change provenance
- create a second writable authority

This standard only defines how existing state is presented to the
operator; internal durable records remain authoritative.

# 8. Integration form (recommended, not mandatory architecture)

Prefer EXTEND_EXISTING over CREATE_NEW. Recommended integration:

- Declarative standard: this file (studio/standards/operator-presentation-mode.md)
- Operational usage: existing operator/runbook interaction patterns;
  no new abstract interaction layer required.
- Test consumption: tests must read real Product Source (this standard),
  not a self-contained model.

No second authority. No architecture change. No vertical change.
No adapter/core change. No product distribution change.
