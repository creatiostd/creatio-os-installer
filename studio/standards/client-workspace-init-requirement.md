---
id: client-workspace-init-requirement
version: "0.1.0-ows3a"
scope: studio-standard
status: draft
binding: DIRECT_CAPABILITIES
layer: studio
vertical: NONE
client_agnostic: true
tool_agnostic: true
case_agnostic: true
second_authority_created: NO
architecture_change: NO
widelab_encoded: NO
---

# Studio Requirement — Client Workspace Init (OWS3A)

Purpose: define the reusable fresh-init requirement for an official
Client Workspace. It establishes that a successful init produces a
workspace that is both technically ready (canonical structure +
packages) and operationally discoverable (operator-facing navigation
available for daily creative work). It does NOT implement the init
integration (OWS3B), fresh E2E (OWS3C), or new architecture.

Architecture boundary (preserved): Requirement / responsibility only.
No second authority. No lifecycle change. No approval mechanism
addition. No canonical promotion mechanism addition.

# 1. Current state preserved

The official `creatio-os init` command (installer / scaffold /
open squad integration) already creates the canonical Client
Workspace. This is NOT false. F6 (Widelab) was an operational
bypass of the init path (OUG_USAGE_PATH_DEFECT), NOT proof that
init is structurally absent (INSTALLER_DEFECT = NO).

Canonical workspace structure (preserved by init): managed, domain,
records, intake, derived, runtime, plus canonical-context
(scaffold/templates, manifest, preflight, open squad).

# 2. Requirement — technical readiness (future init outcome)

A fresh Client Workspace init is TECHNICALLY_READY when:

- Canonical workspace valid (managed/domain/records/intake/derived/
  runtime present; ownership preserved; context templates valid).
- Managed packages valid.
- Client ownership / identity preserved.
- OpenSquad integration valid (preflight / init / validation
  present and executable).
- No second writable authority created.
- No core / adapter / vertical / platform architecture change.

This requirement does NOT claim that the workspace structure is
absent; it confirms and protects the existing official init behavior.

# 3. Requirement — operational discoverability

A fresh Client Workspace init is OPERATIONALLY_DISCOVERABLE when:

- The operator-facing surface defined in
  `studio/standards/client-operator-surface.md` is available (as
  view / navigation / index / resolution — HYBRID materialization
  permitted; physical directory restoration NOT required where index /
  generated / virtual view is sufficient).
- Brand / Strategy / Creative Direction / Brand System / Design
  System / Campaigns / Social Media / Channels / Web / Editorial /
  Presentations / References / Moodboards / Projects / Assets /
  Deliverables / Analytics / Memory are discoverable by the operator.
- Social Media remains an operational surface (not strategic
  origin); channels / adaptations / analytics remain derived /
  navigable.
- Brand System and Design System remain distinct; References and
  Moodboards remain distinct; Campaign ≠ Work; Project ≠ Work.
- OWS1 (operator presentation mode) applies by default (OPERATOR /
  DETAIL on-demand / AUDIT on request) without duplicating
  presentation contract.
- OWS2 (visual materialization) applies: any visual Work reached
  through the operator surface requires real visual materialization
  before inspection / review.

# 4. Implementation boundary

This wave (OWS3A) defines ONLY this requirement. It does NOT:

- Modify the installer init command behavior (OWS3B).
- Modify the scaffold / preflight / manifest directly.
- Create new physical directories except the standard file and its
  test (both in Product Source).
- Implement fresh-init E2E validation (OWS3C).
- Implement INT0 (Intelligence Loop).
- Modify Widelab / clients / case-specific material.

# 5. Ownership / governance

- Product Source: Product Source (this file + standard file +
  focused tests).
- Client Workspace: Client-owned / managed (managed/domain/records/
  intake/derived/runtime; ownership preserved by init).
- Studio standard layer: Studio-managed (methodology; no new
  lifecycle / governance / approval authority).
- Generated / index / virtual navigation: future HYBRID — not
  implemented in this wave.

# 6. Future materialization (OWS3B / OWS3C — out of scope)

When implemented, OWS3B must integrate this requirement into the
installer (init command / scaffold / manifest / open squad) without
duplicating the canonical workspace structure or creating a second
authority. OWS3C must validate a fresh Client Workspace (fresh init
E2E) confirming both technical readiness (canonical workspace +
packages + OpenSquad) and operational discoverability (operator
surface available / navigable) — but only after this requirement
exists in Product Source.

# 7. Validation (this wave — OWS3A focused tests)

Tests for this standard must verify (reading actual Product Source):

- One writable authority preserved (no second store / no second
  lifecycle / no second governance mechanism).
- Operator surfaces are human-facing views / resolutions, not new
  canonical domains / lifecycle / approval contracts.
- Brand / Strategy / Creative Direction discoverability exists
  conceptually (operator view model present in standard; no claim
  of full physical materialization required at this wave).
- Brand System and Design System distinct.
- References and Moodboards distinct.
- Campaign ≠ Work; Project ≠ Work.
- Creative Direction remains horizontal.
- Social Media / Channels do not become strategic origin.
- Analytics remains derived; Memory remains governed.
- Init requirement includes both technical readiness and
  operational discoverability (not just one).
- Init requirement confirms existing canonical workspace (does
  NOT claim workspace is absent).
- F6 interpreted correctly: OUG usage path bypass (not installer
  defect).
- F7 confirmed: creative workspace surface missing (operator
  navigation partial / missing — gap protected by this standard).
- OWS1 reused (no duplicate presentation contract).
- OWS2 reused (visual materialization preserved).
- No Widelab / case-specific semantics.
- No core / adapter / vertical / platform / open squad core
  architecture changes.

Self-contained test model forbidden. Tests must couple to real
Product Source (this file + standard + actual repository structure).
