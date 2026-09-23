---
id: visual-materialization-requirement
version: "0.1.0-ows2"
scope: studio-standard
status: draft
binding: DIRECT_CAPABILITIES
layer: studio
client_agnostic: true
tool_agnostic: true
case_agnostic: true
vertical: NONE
second_authority_created: NO
architecture_change: NO
---

# Studio Standard — Visual Materialization Requirement (OWS2)

Purpose: define the smallest reusable Studio-level rule that prevents a
visual Work from being considered materialized when only technical/status
artifacts exist. Changes presentation/requirement only; does NOT redefine
Deliverable lifecycle, approval, canonical promotion, or Human Visual
Inspection (W3).

Scope: Studio-only (methodology layer). Does NOT expand core, adapter,
vertical, or product distribution. Tool-agnostic (visual execution engine
is external, not this standard). Case-agnostic (no client-specific
evidence encoded here).

Architecture boundary: Studio standard / requirement. No second authority.
No new lifecycle. No new approval contract.
---

# 1. Materialize semantics (reusable rule)

For any Work:

- Preparation steps (Creative Direction; Execution Brief; external visual
  execution handoff) do not by themselves complete materialization.
- Materialization is operationally sufficient for visual judgment only when
  at least one REAL VISUAL ARTIFACT exists that actually shows the visual
  execution.

For non-visual Work: this requirement does not apply.

# 2. Real visual execution artifact (semantic, not file-type)

A real visual artifact materially shows the execution of the selected
Creative Direction and allows a human to judge, where applicable:

- composition
- hierarchy
- form
- visual language
- typography / color / imagery
- spatial relationships
- execution fidelity
- relation to selected direction

It must not merely document:

- status / workflow / provenance / QA / inspection preparation
- system state / architecture / technical instructions
- a plain brief shown as image / PDF / screenshot

File extension alone never determines semantic artifact type.

# 3. Explicit non-qualifying outputs (not visual execution)

The following are valid records/deliverables in their own role but do NOT
satisfy visual materialization:

- technical/status board
- provenance / lineage record
- QA checklist / inspection preparation
- architecture / system-state diagram
- workflow / proposal text exported as image
- screenshot of plain brief

# 4. Conditional application

This requirement applies only when visual judgment is required for the
Work (examples, non-exhaustive): branding execution; creative direction
execution; campaign visual; social creative; page/interface design;
editorial design; presentation design; identity application.

Non-visual Work remains unaffected (examples, non-exhaustive): strategic
diagnosis; written strategy; naming research; analysis; planning.

# 5. Materialize boundary for visual Work

For visual Work, MATERIALIZE preparation includes direction, brief, and
external execution handoff, but MATERIALIZE cannot be considered
operationally ready for visual inspection until REAL_VISUAL_ARTIFACT = YES.

No new lifecycle state is introduced. Existing Deliverable / Work /
revision / provenance / Review / QA relationships remain unchanged.

# 6. Human Visual Inspection boundary (W3 reused)

If VISUAL_JUDGMENT_REQUIRED = YES and REAL_VISUAL_ARTIFACT = NO, then
Human Visual Inspection (W3) cannot be completed.

Inspection remains distinct from Review (ACCEPT / REVISE / REJECT) and
from QA (PASS / WARNING / FAIL / NOT_APPLICABLE). No approval or
canonical promotion is implied by the presence or absence of this
requirement.

# 7. Creative Review boundary

For Work where Review targets actual visual execution, Creative Review
must not be completed using only technical/status artifacts. Review
requires inspectable output appropriate to the Work.

ACCEPT / REVISE / REJECT semantics are preserved unchanged.

# 8. Reuse of provenance / execution / inspection (W1 / W2 / W3)

- W1 (visual execution provenance): source/reference identity, derivative
  identity, lineage — reused, not duplicated.
- W2 (exploratory content safety / external visual execution
  handoff): this standard reuses W2's handoff and safety practices as-is
  and does not redefine or own external visual execution; the engine
  remains tool-agnostic and vendor-agnostic.
- W3 (Human Visual Inspection): reused; this standard provides only the
  material prerequisite, not a new inspection mechanism.

# 9. Visual execution engine boundary

Execution engine (vendor / tool / platform) is external and identified
at runtime / phase. This standard does not mandate any provider
(OpenAI / Claude / Claude Design / Midjourney / Adobe / Figma / etc.).
Studio directs; tools execute.

# 10. No second authority / no case-specific encoding

No second writable truth store is created. No client name, project
code, or specific creative-direction content is encoded in this
standard. The requirement is client-agnostic, tool-agnostic, and
case-agnostic.

# 11. Deliverable / revision continuity

Real visual artifacts remain associated with existing:

- Work
- Deliverable
- revision
- provenance (W1)
- Review
- QA

No new Deliverable contract, approval mechanism, or canonical claim is
created.
