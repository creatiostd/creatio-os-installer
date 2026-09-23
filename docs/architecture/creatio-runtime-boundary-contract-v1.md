# CREATIO-ARCH-10C — RUNTIME BOUNDARY CONTRACT v1

RUNTIME_BOUNDARY_CONTRACT_V1

Status: ARCHITECTURE CONTRACT — normative freeze. Not implementation.
Source of truth: Docs/architecture/creatio-runtime-authority-dependency-map-v1.md
Evidence (live, un-repaired): src/runtime/materializer.js; src/product-operations/deliverableModel.js; src/product-operations/exec-context/; src/product-operations/exec-router/; adapters/opensquad/; Resolver contracts; Governance promotion boundary.

---

## 1. RUNTIME AUTHORITY

Runtime uniquely owns derived execution/materialization state under Client Instance runtime root: builds, manifests, materialized output, runtime sessions, runtime session workspaces, runtime failure provenance. State is reconstructable and non-canonical.

MUST NOT become authority for: Product Operations Work, Deliverable, Review, QA, Operational Feedback, canonical Context, Evidence, Governance decisions, approvals/promotions, Studio methodology, Vertical definition, managed installation state, or any canonical domain mutation.

---

## 2. RUNTIME CALLER BOUNDARY

Execution Control is intended admission boundary for new execution into Runtime. Execution Control decides WHETHER/HOW execution may proceed and carries selected executor/adapter decision. Runtime begins only after execution has been admitted. Resolver produces resolution data but is not execution authorization. Governance is read-only Runtime dependency where governed provenance must be verified. Product Operations MUST NOT directly initiate Runtime materialization or Session execution. Product Operations may only reference/read Runtime provenance through a Runtime-owned lookup/reference boundary.

---

## 3. BUILD_IDENTITY_BOUNDARY

Build_ref: semantic logical build identity. Originates from Resolver/Core contract. Remains externally meaningful. Preserved in Runtime records and cross-subsystem references.
Fs_key: Runtime-owned derived physical storage key. May be deterministically derived from build_ref. Is NOT replacement identity. Is NOT independently derived by Product Operations or external subsystems.

External subsystems MUST NOT construct physical Runtime paths from build_ref. Semantic build_ref lookup/reference resolution belongs behind Runtime Boundary.

Active Integration Contract Defect (recorded, not repaired): Product Operations existence check on Runtime/builds/<buildRef>.json constructs physical Runtime path from semantic build_ref. Correction direction (conceptual only): semantic resolution behind Runtime boundary; physical exploration inside Runtime only.

---

## 4. EXPLICIT_ADAPTER_BINDING_REQUIRED

Vertical selection MUST NOT imply adapter selection. Selected Vertical artifact (including any vertical.* artifact) is not sufficient evidence that OpenSquad or any adapter was selected. Runtime MUST NOT infer provider/engine/adapter choice from Vertical identity. Executor/adapter choice must arrive through explicit admitted execution Binding from Execution Control. Runtime may consume/use that explicit binding; Runtime does not own policy that selected it. Adapter code owns provider/engine-specific representation translation.

Legacy debt (do NOT delete/repair in ARCH-10C): resolutionBindsOpenSquad() behavior and opensquad/compatibility.json emission remain ADAPTER-SPECIFIC BOUNDARY LEAK / LEGACY COMPATIBILITY DEBT.

---

## 5. RUNTIME_SESSION_IS_NOT_CLIENT_WORKSPACE

A Runtime session is: ephemeral operational execution state; associated with one semantic build_ref; independently identified by session_id; many sessions may reference one build; owner of runtime session workspace (Runtime/workspaces/<session_id>). It is NOT the Client Workspace defined by ARCH-08. Creating or failing a Runtime session MUST NOT mutate deterministic build identity or canonical domain state.

---

## 6. RUNTIME_FAILURE_IS_OPERATIONAL_PROVENANCE

Runtime failure records are operational provenance only. A Runtime failure MUST NOT: mutate Work authority; create/reject Deliverable; change Review/QA authority; create Governance decisions; promote Context; alter approval state; become canonical business state. Failures may reference session_id, build_ref, execution stage, failure code, operational detail.

---

## 7. PRODUCT_OPERATIONS_RUNTIME_REFERENCE_ONLY

Product Operations owns Deliverable and authoritative operational records. Runtime owns Runtime build/session/materialization state. Runtime MUST NOT implicitly create Product Operations Deliverables. Product Operations MUST NOT reproduce Runtime physical-key semantics. Product Operations record may retain semantic build_ref provenance without becoming Runtime authority. Reference/read of Runtime provenance must flow through Runtime-owned boundary.

---

## 8. RUNTIME INPUTS (conceptual)

Client Instance boundary / instanceRoot; validated Resolver result; original resolver request/context-selection information only where necessary to materialize selected resolution; admitted execution information from Execution Control; explicit executor/adapter binding when execution requires one; read-only governed provenance required for integrity verification. No final ARCH-10D serialization/schema invented.

---

## 9. RUNTIME OUTPUTS (conceptual)

Semantic build reference; Runtime-owned storage/reference locator; build/materialization status; manifest/provenance; materialized output reference; session identity; runtime workspace reference; failure provenance. Physical paths exist as Runtime implementation details or execution I/O locators; must not become cross-subsystem identity.

---

## 10. FORBIDDEN CYCLES

Runtime -> Product Operations authority mutation; Runtime -> Governance mutation; Runtime -> canonical Context mutation; Runtime -> managed mutation. Product Operations -> Runtime materialization authority; Product Operations -> Runtime physical-key derivation. Vertical -> implicit adapter selection; Runtime -> provider policy selection. Runtime success -> approval; Runtime failure -> rejection/approval/governance decision.

---

## 11. CURRENT VS TARGET

Current (recorded un-repaired): (1) build_ref/fs_key Product Operations integration defect; (2) OpenSquad adapter inference leak; (3) Execution Control candidates still physically under src/product-operations/; (4) no formal production Execution Control -> Runtime invocation.
Target (this contract): Execution Control is exclusive admission boundary; build_ref semantic / fs_key derived inside Runtime; adapter binding explicit from Execution Control; session is ephemeral/non-workspace; failure is provenance-only; Product Operations references Runtime only through boundary.

---

## 12. ARCH-10D HANDOFF (ARCH_10D_HANDOFF_READY)

ARCH-10D must define exact Execution Control <-> Runtime interface, including: admitted execution request shape; execution identity; build_ref transport; explicit executor/adapter binding; session creation responsibility; Runtime response/result shape; failure propagation; idempotency/retry expectations; which physical Runtime references may cross boundary. Not implemented in ARCH-10C.

---

MARKERS: RUNTIME_BOUNDARY_CONTRACT_V1 BUILD_IDENTITY_BOUNDARY EXPLICIT_ADAPTER_BINDING_REQUIRED RUNTIME_SESSION_IS_NOT_CLIENT_WORKSPACE RUNTIME_FAILURE_IS_OPERATIONAL_PROVENANCE PRODUCT_OPERATIONS_RUNTIME_REFERENCE_ONLY ARCH_10D_HANDOFF_READY

FINAL CREATOR RESULT: READY_FOR_INDEPENDENT_REVIEW. Architecture contract complete and internally consistent. No production implementation authorized; allowed path only (docs/architecture/creatio-runtime-boundary-contract-v1.md) modified.
