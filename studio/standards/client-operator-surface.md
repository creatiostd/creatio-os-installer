---
id: client-operator-surface
version: "0.1.0-ows3a"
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
widelab_encoded: NO
---

# Studio Standard — Client Operator Surface (OWS3A)

Purpose: define the reusable human-facing navigation model for the
Client Workspace operator surface. It makes operational Studio
concepts discoverable without creating new canonical domains,
lifecycle stores, writable truth stores, or vertical structures.

Scope: Studio-only (methodology layer). Does NOT expand core,
adapter, vertical, product distribution, or client workspace
architecture. Does NOT resolve F5 (visual materialization — OWS2).
Does NOT implement F6 (init integration — OWS3B). Does NOT
implement F7 full materialization (OWS3C).

Architecture boundary (preserved): Studio standard / presentation
responsibility only. No second authority. No new lifecycle. No
new approval contract. Existing W1 / W2 / OWS1 / OWS2 reused.

# 1. Operator surfaces (human-facing views, not new domains)

The following surfaces are OPERATOR DISCOVERY VIEWS over existing
canonical responsibilities. They are NOT separate writable stores:

- Brand (business/brand context; positioning; audiences; personality;
  verbal identity; visual identity; assets; references; decisions)
- Strategy (marketing / communication strategy; objectives; pillars;
  content-mother; channel adaptations)
- Creative Direction (horizontal; usable across branding / campaigns /
  social / web / editorial / presentations; NOT a vertical)
- Brand System (visual/verbal identity system — distinct from Design System)
- Design System (component / typography / color / layout foundations)
- Campaigns (themes / pillars — NOT Work)
- Social Media (operational surface; not strategic origin)
  - Instagram, LinkedIn, Facebook, Other
  - Planning / content / adaptations / published / analytics
- Channels (channel adaptations; not strategy origin)
- Web (site / interface execution)
- Editorial (editorial layout / publication design)
- Presentations (slide / deck design)
- Moodboards (curated directional compositions — NOT references)
- References (source / reference material — NOT moodboards)
- Projects (project coordination — NOT Work)
- Assets (reusable client-owned visual material per existing ownership)
- Deliverables (actual outputs under Product Operations lifecycle)
- Analytics (derived; not canonical source of truth)
- Memory (governed authoritative client knowledge; learning != canonical)

# 2. Required distinctions preserved

- Brand System != Design System
- References != Moodboards
- Creative Direction != Design System
- Campaign != Work
- Project != Work
- Capability != Skill
- Capability != Vertical
- Channel != Strategy

# 3. Strategic hierarchy preserved

Business / Brand → Objectives → Marketing Strategy → Communication
Strategy → Audiences → Pillars / Campaigns / Themes → content-mother
→ channel adaptations → channels → Social Media (operational).

Social Media remains an operational surface; never the strategic
origin.

# 4. Brand surface (operator view)

May expose: context / positioning / audiences / personality /
verbal identity / visual identity / Brand System / assets /
references / decisions / projects / deliverables. Canonical truth
governed by existing Context / Governance.

# 5. Creative Direction (horizontal)

Creative Direction remains usable across branding / campaigns /
social / web / editorial / presentations. It is NOT turned into a
Vertical. Reuses W1 provenance / W2 handoff / W3 inspection
behavior where applicable.

# 6. Moodboards / References

References = source / reference material (origins, inspiration).
Moodboards = curated directional selections / compositions.
Operator surface distinguishes both; no duplicate authority.

# 7. Projects / Campaigns / Work

Project ≠ Work; Campaign ≠ Work. Operator surface may navigate
them naturally; canonical Work remains operational coordination
authority.

# 8. Assets / Deliverables / Analytics / Memory

Assets = reusable client-owned / managed visual material (existing
ownership preserved).
Deliverables = outputs under Product Operations lifecycle.
Analytics = derived; Memory = governed authoritative client
knowledge; Learning ≠ automatic canonical truth.
No second persistence / lifecycle authority created.

# 9. Physical / Generated / Index / Virtual

Not every concept requires a physical directory. The operator
surface must support future HYBRID materialization (physical +
generated / index + virtual navigation) where H0 recommends it.
Canonical / client-owned / generated / index / virtual distinctions
preserved where useful.

# 10. OWS1 integration

Reuses studio/standards/operator-presentation-mode.md.
OPERATOR remains default. DETAIL / AUDIT are on-demand only.
No duplication of presentation contract.

# 11. OWS2 integration

Reuses studio/standards/visual-materialization-requirement.md.
Visual Work reached via operator surface still requires real
visual materialization (REAL_VISUAL_ARTIFACT = YES) before
inspection / review (W3). No duplication of OWS2.

# 12. One writable authority / multiple human views

ONE_WRITABLE_AUTHORITY = YES.
MULTIPLE_HUMAN_VIEWS = YES (operator-facing navigation over
existing canonical structures — not duplicate truth stores).

# 13. No legacy tree restoration

The historical 17-root creative/marketing tree is preserved as
mental model only — not restored as authoritative scaffold.
Mapping must preserve useful human navigation without
restoring obsolete authority / layout assumptions.

# 14. No case-specific encoding

Widelab / OUG-E1 / PNG / copy / layout / specific direction are
NOT encoded in this standard. Case-agnostic.

# 15. No new approval / lifecycle / canonical promotion

No new Deliverable contract, approval mechanism, or canonical
claim is created. Existing Review / QA / provenance / lineage
relationships preserved unchanged.
