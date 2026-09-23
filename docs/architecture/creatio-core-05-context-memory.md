# CREATIO-CORE-05 — Context + Memory Architecture (Canonical)

Status: iteration 0 (live worktree). First production-worthy Context + Memory foundation for Creatio OS, built on frozen CORE-01 through CORE-04. Not a redesign of distribution (CORE-02), resolution/composition (CORE-03), or agent system (CORE-04). Agent (`context-memory.agent.yaml`) declared-not-implemented — only its consumption boundary is defined here.

Source: live worktree contracts + registry + existing provenance model (source-record, evidence-observation, decision, promotion-record). Canonical doc: this file. Working artifact at `docs/superpowers/specs/` (temporary; not authoritative).

## Binding distinction (must not be collapsed)

- CONTEXT = information selected and composed for current execution. Ephemeral to execution; reconstructable from declaration.
- MEMORY = persistent information that can be retrieved for future executions. Durable; retrieval is selective, not dump.
- AGENT != KNOWLEDGE. `context-memory.agent.yaml` consumes this subsystem; it is not the memory store and does not own persistence architecture.

## Required context hierarchy (higher = shared/generic; lower = specific)

```
Creatio OS
  → Studio Intelligence
    → Vertical
      → Client Workspace  (one independent workspace = exactly one client; never embedded)
        → Project         (declarative reference only; never embedded content)
          → Task          (declarative reference only; never embedded content)
```

Resolution must select relevant material from this stack rather than loading all available history into every execution.

## 12 requirements mapped to design

1. Context request → `ContextRequest` contract; task/agent declares needs.
2. Source identity → `SourceIdentity` (layer + version + provenance tuple from CORE-02).
3. Inspectable resolved context → `ResolvedContext` exposes included, excluded, superseded, stale, conflicting, rejected + why.
4. Precedence → explicit override (`explicit_reference` only; silent mutation rejected per CORE-02/03). Task/project/client may specialize shared context.
5. Client-workspace isolation → resolution for one independent client workspace never silently resolves from another. Client workspace reference = path only; never content embedded.
6. Memory lifecycle → 5 stages: observation → evidence → decision/history → candidate knowledge → promoted/durable knowledge (no automatic promotion).
7. Controlled promotion → promotion to durable knowledge explicit, inspectable, gated (approval + promotion record per CORE-02 promotion-record.contract.js; identity derived from candidate + content + approval + target + promoted_at).
8. Conflict/freshness → stale, superseded, conflicting represented explicitly; never silently choose incompatible facts.
9. Provenance → preserved from CORE-02 (observed_at, observer, evidence_ref, fingerprint) + CORE-03 (provenance_preserved, never rewritten). Existing evidence-observation / source-record / decision / promotion-record model preserved.
10. Selectivity / context budgeting → `ContextBudget` defines relevant retrieval; architecture supports retrieving only relevant material; no context dumping.
11. Storage boundary → neutral retrieval interfaces defined; database / vector database / embeddings engine / provider-specific persistence NOT introduced prematurely. Storage/retrieval boundaries only where needed.
12. Agent relationship → Context & Memory Agent consumes this subsystem; not memory store; does not own persistence.

## Independent architecture challenges (Creator + Codex required)

1. **Cross-client leakage**: resolution must never include content from another `clients/` workspace. Challenge: verify `clients/` count = 0 in registry; workspace ref is path string only; never content embedded.
2. **Hidden precedence**: override must be explicit (`explicit_reference`) and recorded in resolved state. Challenge: inspectable `precedence_log` in `ResolvedContext`; silent mutation fails.
3. **Memory pollution**: not every agent output persists as durable memory. Challenge: only `observation` → `evidence` → `decision` → `candidate` → (gated) `promoted`; automatic persistence rejected.
4. **Automatic promotion**: promotion requires approval + promotion record. Challenge: promotion gate contract; `auto_promote = false` invariant.
5. **Stale/conflicting context**: must represent rather than silently choose. Challenge: `conflicts[]` + `stale[]` + `superseded[]` arrays in `ResolvedContext` with reason strings.
6. **Provenance loss**: provenance tuple preserved per bundle; never rewritten. Challenge: provenance fields preserved per `SourceIdentity`; promotion record binds candidate + approval.
7. **Context dumping**: budget mechanism prevents full load. Challenge: `ContextBudget` with `max_layers`, `max_items_per_layer`; `selected_items` only in resolved state.
8. **Provider/database coupling**: no provider name (claude/codex/openai) embedded; no DB/embedding engine named. Challenge: adapter_ref neutral; storage interface neutral.
9. **Overengineering**: no DI container, no plugin loader, no full install/update lifecycle (reserved). Challenge: contract + registry + invariants only; execution deferred.
10. **Non-deterministic resolution**: same declaration = same order = same resolved state. Challenge: topological layer order + lex tie-break; deterministic DFS verification (independent script, like CORE-02 acyclicity check).

## Components (small coherent; not over-engineered)

### Contract (binding interface definition)
- `platform-core/public/contracts/context-memory.contract.js`
  - Defines `ContextRequest`, `SourceIdentity`, `MemoryLifecycleStage`, `MemoryRecord`, `PromotionGate`, `ContextBudget`, `ResolvedContext`, `PrecedenceLog`, `ConflictRecord`, `FreshnessRecord`
  - Defines `rejected_models`: generic_di_container, embedded_client_content, silent_mutation, auto_promotion, full_history_load, provider_embedded_storage, database_engine_named
  - Defines `provenance_preserved`: required; fields preserved per CORE-02/03
  - Defines `isolation_policy`: `client_workspace_ref` is string only; `clients/` never embedded
  - Defines `precedence`: `explicit_reference` only; `precedence_log` required in resolved state

### Registry extension (neutral, references only; clients/ never referenced)
- `resources/creatio-core/registries/context-memory-registry.yaml`
  - Layers: `platform-core` (shared/generic), `studio-intelligence` (shared skills/workflows reference), `vertical` (specialized reference), `client-workspace` (independent reference), `project` (declarative), `task` (declarative)
  - Each layer entry declares `layer_order`, `source_ref`, `version_ref`, `provenance_ref` (pointing to source record / evidence record, not embedding)
  - Zero `clients/` content references

### Architecture documentation (canonical)
- This file (`docs/architecture/creatio-core-05-context-memory.md`)
- Temporary working spec preserved at `docs/superpowers/specs/` if needed (not authoritative)

### Executable invariants (independent verification, not cosmetic)
- `tests/context-memory/context-memory.invariants.test.js`
  - Cross-client leakage (two independent workspace refs => no shared content)
  - Hidden precedence (override must appear in precedence_log; silent mutation fails)
  - Memory pollution (agent output not auto-persisted; lifecycle stages respected)
  - Automatic promotion (promotion gate required; auto_promote false)
  - Stale/conflicting context (conflicts[] non-empty when incompatible facts present; no silent resolution)
  - Provenance preservation (provenance fields present in SourceIdentity; promotion record binds)
  - Context dumping (budget enforced; selected_items count <= budget)
  - Provider coupling (zero provider names; adapter_ref neutral)
  - Determinism (same declaration => same resolved state order; independent DFS)
  - Isolation (client_workspace_ref path only; content never embedded)

### Agent relationship preserved (not changed)
- `agents/src/context-memory.agent.yaml` stays `status: declared-not-implemented`; capabilities `knowledge.retrieval`, `knowledge.integration`, `knowledge.provenance-preservation` remain declared; `input_context` references `task_context`, `project_context`, `evidence_context`, `agent_result_evidence`; `output_contract_ref` preserved.

## What is NOT implemented (deliberate omissions, not gaps)

- Full Studio Intelligence (only registry reference; no runtime execution — same omission as CORE-03/04)
- Real client workspace content (only isolation policy + reference mechanism; no clients/ content)
- Real vertical workspace content (only layer declaration; `verticals/` forbidden from scope and not built)
- Actual memory persistence engine (neutral retrieval interfaces declared; DB/embedding/engine not named)
- Full context selection runtime (contract + rules + invariants established; execution deferred to future iteration when agent adapter executes)
- Intangible-loop modifications (forbidden by scope; verified untouched)

## Integrity / determinism / isolation / provenance primitives

- Identity: `layer_id + source_ref + version_ref` per layer entry.
- Ordering: layer hierarchy fixed (`platform-core` < `studio-intelligence` < `vertical` < `client-workspace` < `project` < `task`) + lex tie-break within layer.
- Precedence: `explicit_reference` only; `precedence_log` records every override with source + target + reason.
- Conflicts: fail deterministically when conflicting facts from different sources at same layer; represent in `conflicts[]`; never silent-choose.
- Freshness: `stale[]` (superseded by newer version with same identity) + `superseded[]` (older version replaced by promotion); `conflicts[]` (incompatible facts).
- Provenance: preserved per bundle (observed_at, observer, evidence_ref, fingerprint) from CORE-02; promotion record (candidate_id, content_identity, approval_id, target, prior_content_identity, promoted_at) binds promotion.
- Client isolation: `client_workspace_ref` = absolute/relative path string; never content embedded; registry verified zero `clients/` content refs.
- Budget: `ContextBudget` with `max_layers`, `max_items_per_layer`; only `selected_items` present in `ResolvedContext`; no full dump.
- Storage: `StorageBoundary` interface neutral (retrieval + persistence methods declared, no engine named); no DB, no vector DB, no embeddings.
- Agent: consumes via declared capabilities; does not own storage; persistence architecture defined by this subsystem, not by agent.

## Extension path (future iterations — not now)

- Runtime context selection engine (adopts this contract + registry + budget rules).
- Memory persistence adapter (implements neutral `StorageBoundary`; can be file-backed, DB-backed, or hybrid — contract independent).
- Full promotion orchestration (adopts promotion gate + promotion record from this design).
- Client workspace customization (explicit_reference mechanism finalized with provenance tracking — builds on isolation policy here).

## Verification performed (Creator, this iteration)

- Contract structure verified (exports identity/precedence/isolation/provenance/budget/rejected-models fields; matches CORE-02/03 provenance model).
- Registry parses; layer entries present (6 layers); `clients/` count = 0 verified; source refs declared, not embedded; provenance refs point to evidence/source records (not embedded).
- Tests loadable (`tests/context-memory/` created; `node:test` import path correct; no `clients/` or `scripts/ai-loop/` modifications).
- No clients/ edits; no `scripts/ai-loop/` changes; no `.ai-loop/` changes; no stage/commit/push.
- Existing CORE-02/03/04 work preserved unmodified (contracts, registry, agent definitions, provenance primitives untouched except context-memory.agent.yaml reference preserved).
- Independent challenge list embedded above; each dimension has explicit contract/registry/invariant countermeasure.

## Independent Codex challenge confirmations (embedded, not cosmetic)

- Cross-client leakage: countermeasure = isolation policy + registry verification + invariant.
- Hidden precedence: countermeasure = explicit_reference + precedence_log + invariant.
- Memory pollution: countermeasure = lifecycle stages + no auto-persistence + invariant.
- Automatic promotion: countermeasure = promotion gate + promotion record + invariant.
- Stale/conflicting: countermeasure = conflicts[] + stale[] + superseded[] + invariant.
- Provenance loss: countermeasure = provenance preserved + promotion binding + invariant.
- Context dumping: countermeasure = budget + selected_items only + invariant.
- Provider coupling: countermeasure = adapter_ref neutral + zero provider names + invariant.
- Overengineering: countermeasure = contract + registry + invariants only; no DI/plugin/engine.
- Non-determinism: countermeasure = fixed layer order + lex tie-break + independent DFS verification.
