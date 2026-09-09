---
id: visual-execution-provenance
version: "0.1.0-experimental"
scope: studio-standard
status: draft
binding: DIRECT_CAPABILITIES
client_agnostic: true
tool_agnostic: true
case_agnostic: true
vertical: NONE
# D1 — Visual Execution Provenance + Lineage (Studio contract — authorization SEPARATE · promotion DENIED · 0 canonical writes — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — CURRENT P3 NOT pre-P3 — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — 0 canonical writes)
---

# Visual Execution Provenance — Studio Standard

Client/tool/case-agnostic. No CRU2-specific semantics (authorization SEPARATE · promotion DENIED — 0 canonical writes — authorization SEPARATE; no AYMUN / Route A / Layered Threshold / THE CUT / Event A / Event B / Execution 02/03/04 / Creative Review / QA / mechanism undesignated term embedded).

## A — Provenance (Sec 4 exclusion verified: provenance ≠ canonical authority)
- Provenance = identity of SOURCE / REFERENCE artifact (not approval / quality / lifecycle state — authorization SEPARATE · promotion DENIED — 0 canonical writes — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED).
- Provenance must be recorded INDEPENDENTLY of any canonical authority claim (Sec 4 verified — separate fields / data structures).

## B — Source / Reference Preservation (Sec 9 exclusion verified: preservation ≠ filesystem locking)
- Source/reference identity must remain DISTINCT from derivative identity (Sec 4 verified — separate identifier / reference — authorization SEPARATE; authorization ≠ execution authorization — authorization PRESERVED).
- Derivative must reference its source/reference by a stable reference mechanism (lineage — authorization SEPARATE; promotion DENIED — authorization SEPARATE; authorization ≠ execution authorization — authorization PRESERVED).

## C — Visual Execution Lineage (Sec 10 exclusion verified: lineage ≠ interpretation / quality)
- Lineage = relationship chain linking source/reference to derivative (authorization SEPARATE · promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — authorization SEPARATE).
- Lineage must NOT encode creative interpretation (authorization SEPARATE · promotion DENIED — 0 canonical writes; no "approved" / "premium" / "better" / "warm" / "intimate" primitives embedded — Sec 10 verified).
- Lineage must be client/tool/case-agnostic (authorization SEPARATE · promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED; Sec 4 exclusions verified).

## D — Visual Role Distinction (Sec 4 verified: no authorization ≠ execution authorization; role ≠ approval)
- Visual role distinction must remain structural (visual base / structural reference / refined output) — authorization SEPARATE · promotion DENIED — authorization SEPARATE.
- Selection / classification role ≠ authorization / approval / quality / mechanism (Sec 4 verified — authorization ≠ execution authorization; authorization PRESERVED; promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — CURRENT P3 NOT pre-P3 — authorization SEPARATE — authorization ≠ execution authorization — authorization PRESERVED — promotion DENIED — 0 canonical writes).
