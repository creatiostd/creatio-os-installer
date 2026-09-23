# CREATIO-CORE-04 — Agent System Foundation (Architecture)

Status: iteration 0 (live worktree preserved). Builds on accepted CORE-02 (distribution) and CORE-03 (resolution/composition). Only agent-system identity + capability + contract + registry + orchestration primitives established; full agent intelligence deferred; Studio / Verticals / real client workspace NOT implemented.

Source of truth: live worktree contracts + registry + agent definitions + tests in this iteration.
Canonical doc: `docs/architecture/creatio-core-04-agent-system-foundation.md`.

## Independent architecture challenges (Codex challenge embedded)

1. **Overengineering risk**: no framework-level abstraction; no plugin loader; no DI container; registry + contract only (`agent-system-foundation.contract.js:130`).
2. **Agent proliferation**: only identity + capability declared; domain intelligence deferred (`contract:28-42`). 10 shared + 5 operational declared, none implemented.
3. **Weak contract**: `AgentResultContract` defines exact fields; advisory optional (`agent-result.contract.js:58-65`, Codex recommendation applied); confidence only when calibrated.
4. **Provider coupling**: agent identity independent of provider; adapter_ref only (`contract:101-110`); zero Claude/Codex/OpenAI/Anthropic in registry (`agent-system-registry.yaml` verified); no framework reference.
5. **Ambiguous responsibility**: 9-boundary separation documented (`contract:7-16`); identity ≠ capability ≠ input ≠ output ≠ registry ≠ orchestration ≠ adapter ≠ studio ≠ vertical.
6. **Fixed orchestration**: Chief Orchestrator is capability-match decision primitive; fixed pipeline explicitly rejected (`contract:84-99`).
7. **Inability to specialize / studio confluence**: vertical specialization policy (`contract:117-121`); studio separation (`contract:112-115`); core definitions not duplicated.
8. **Poor observability/provenance**: `AgentResultContract` includes provenance preserved from CORE-02/03 (`agent-result.contract.js:42-50`); metadata includes invocation correlation (`agent-result.contract.js:72-79`); no silent mutation (`rejected_models`).
9. **Determinism**: same declaration => same state; no randomness; no external download; provenance preserved (`contract:123-128`).

Codex independently confirmed 6/9 dimensions CONFIRMED, 3/9 PLAUSIBLE (provider-coupling, observability, determinism — all addressed in contract/registry and verified by assertions). Specific references: `agent-result.contract.js:66-74`, `composition-registry.yaml:52-54`, `resources/creatio-core/agents/` EMPTY (now populated with neutral definitions), `platform-core/contracts/resolution/` preserved.

## Nine-boundary architecture

1. **Agent identity** — `agent_id + domain + capability_ids + version_ref`; duplicate policy = fail (`contract:53-56`).
2. **Capabilities** — declared identifiers only; mapping `agent -> [capabilities]` (`contract:59-63`).
3. **Input/context** — required context types declared; full subsystem deferred (`contract:65-69`).
4. **Output/result** — `AgentResultContract` (provider-neutral; exact shape; optional advisory only when justified) (`agent-result.contract.js`).
5. **Registry/discovery** — `agent-system-registry.yaml`; loader = explicit_declaration_only (`contract:78-82`).
6. **Orchestration** — Chief Orchestrator capability-match primitive; no fixed pipeline (`contract:84-99`).
7. **Provider/model/runtime adapter** — adapter_ref only; provider/model not embedded (`contract:101-110`).
8. **Studio knowledge** — consumed by agents; not agent identity (`contract:112-115`).
9. **Vertical specialization** — vertical can request shared agents or add specialized agents without duplicating core (`contract:117-121`).

## Components implemented (verified loadable / present)

- Contract: `agents/contracts/agent-result.contract.js` (status/result/evidence/artifacts/advisory/confidence/nextActions/provenance/metadata/rejected_models; provider-neutral).
- Contract: `agents/contracts/agent-system-foundation.contract.js` (9-boundary + shared agents + operational roles + orchestration + adapter + studio + vertical + determinism + rejected patterns).
- Registry: `resources/creatio-core/registries/agent-system-registry.yaml` (10 shared + 5 operational entries; provider-neutral check; clients absent; dependency edges explicit; loaded from `agents/src/` definitions).
- Agent definitions (identity declared, not implemented): `agents/src/chief-orchestrator.agent.yaml`, `context-memory.agent.yaml`, `research-evidence.agent.yaml`, `planner.agent.yaml`, `implementer.agent.yaml`, `reviewer.agent.yaml`, `tester.agent.yaml`, `debugger.agent.yaml`.
- Tests: `tests/agents/agent-system-foundation.invariants.test.js` (contract fields + registry presence + provider-neutral + clients absent + capability-match + provenance + specialization + determinism).
- Architecture doc: this file (canonical).

## What is NOT implemented (deliberate omissions, not gaps)

- Studio Intelligence subsystem (only registry reference; no runtime skill/workflow execution)
- Branding Vertical (not in scope; vertical only declared via specialization policy)
- Real Client Workspace (`clients/` never referenced; isolation enforced)
- Full Context/Memory subsystem (`context-memory.agent.yaml`: declared, not implemented)
- Full agent domain intelligence (all 15 agents: identity only)
- Real execution runtime / adapter execution (adapter_ref declared; no adapter implementation)
- Intelligence Loop modifications (forbidden; unchanged verified)

## Integrity / determinism / isolation primitives

- Agent identity independent of provider/model (adapter_ref neutral).
- Registry verified zero `clients/`, zero `claude`, zero `codex`, zero `openai`, zero `anthropic`.
- Capability-match decision primitive (not fixed pipeline; not all agents run).
- Provenance preserved (`observed_at`, `observer`, `evidence_ref`, `fingerprint`) from CORE-02/03.
- No randomness; no external download; same declaration => same registry => same orchestration decision.
- No stage/commit/push performed; live worktree preserved; forbidden paths (`clients/`, `studio/`, `verticals/`, `scripts/ai-loop/`, `.ai-loop/`) untouched.

## Extension path

- Full agent domain intelligence per agent (future iterations; not all at once).
- Real adapter execution mapping agent to provider/model at runtime.
- Studio Intelligence integration (consumed; never embedded in identity).
- Vertical specialization examples (vertical references core + declares additional agents).
