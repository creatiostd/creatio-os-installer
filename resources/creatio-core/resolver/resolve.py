#!/usr/bin/env python3
"""
Resolver deterministico do Creatio Core.

Materializa uma instancia do blueprint monthly-content-planning em:
  - squads/monthly-content-planning/instance.yaml
  - squads/monthly-content-planning/_build/manifest.yaml

Sempre materializa. NUNCA aborta. status: blocked | ready e decidido
exclusivamente pelo estado do contexto canonico (state: approved).

Calculo de build_ref:
  - SHA-256 sobre representacao canonica do proprio _build/manifest.yaml
  - Canonicalizacao: ordenacao recursiva de chaves YAML
  - Campos EXCLUIDOS do hash (para evitar circularidade):
      build_ref
      derived.build_ref
      derived.manifest_sha256
  - Serializacao: YAML, sem aliases, sem flow style

Uso:
  python3 _creatio-core/resolver/resolve.py --period 2026-09
"""

import argparse
import hashlib
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import yaml


# --------------------------------------------------------------------------
# Constantes de paths
# --------------------------------------------------------------------------

REPO_ROOT = Path(__file__).resolve().parents[2]
CORE_ROOT = REPO_ROOT / "_creatio-core"
SQUAD_DIR = REPO_ROOT / "squads" / "monthly-content-planning"


# --------------------------------------------------------------------------
# Helpers de leitura e canonização
# --------------------------------------------------------------------------

def read_yaml(path: Path) -> Any:
    if not path.exists():
        return None
    with open(path) as f:
        return yaml.safe_load(f)


def read_yaml_required(path: Path) -> Any:
    if not path.exists():
        sys.exit(f"ERROR: required file not found: {path}")
    with open(path) as f:
        return yaml.safe_load(f)


def extract_frontmatter(path: Path) -> Dict[str, Any]:
    """Extrai o frontmatter YAML de um arquivo Markdown. Retorna {} se ausente."""
    if not path.exists():
        return {}
    with open(path) as f:
        lines = f.readlines()
    if not lines or lines[0].strip() != "---":
        return {}
    end = None
    for i, line in enumerate(lines[1:], start=1):
        if line.strip() == "---":
            end = i
            break
    if end is None:
        return {}
    return yaml.safe_load("".join(lines[1:end])) or {}


# --------------------------------------------------------------------------
# Canonic JSON para hashing
# --------------------------------------------------------------------------

def canonical_json(obj: Any) -> str:
    """
    Serializacao canonica:
      - chaves ordenadas recursivamente
      - sem aliases
      - separadores estaveis
    """
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


# --------------------------------------------------------------------------
# Carregamento de blueprints, workflow, state machine, agents, skills
# --------------------------------------------------------------------------

def load_blueprint() -> Dict[str, Any]:
    return read_yaml_required(CORE_ROOT / "blueprints" / "monthly-content-planning.blueprint.yaml")["blueprint"]


def load_workflow() -> Dict[str, Any]:
    return read_yaml_required(CORE_ROOT / "workflows" / "recurring-planning.workflow.yaml")["workflow"]


def load_state_machine() -> Dict[str, Any]:
    path = CORE_ROOT / "state-machines" / "monthly-content-planning.state-machine.yaml"
    return read_yaml_required(path)["state_machine"]


def load_agent(agent_id: str) -> Dict[str, Any]:
    return read_yaml_required(CORE_ROOT / "agents" / f"{agent_id}.agent.yaml")["agent"]


def load_skill(skill_id: str) -> Dict[str, Any]:
    """Lê apenas o frontmatter YAML de SKILL.md (não parseia o corpo Markdown)."""
    path = CORE_ROOT / "skills" / skill_id / "SKILL.md"
    if not path.exists():
        sys.exit(f"ERROR: skill SKILL.md not found: {path}")
    return extract_frontmatter(path)


def load_standard(standard_id: str) -> Dict[str, Any]:
    """Lê apenas o frontmatter YAML de standard.md."""
    path = CORE_ROOT / "standards" / f"{standard_id}.md"
    if not path.exists():
        sys.exit(f"ERROR: standard not found: {path}")
    return extract_frontmatter(path)


# --------------------------------------------------------------------------
# Validacao do read set
# --------------------------------------------------------------------------

# Read set minimo exigido pelo vertical slice (do blueprint.reads_context)
REQUIRED_READ_SET = [
    "brand/context.md",
    "brand/positioning.md",
    "brand/audience.md",
    "brand/messaging.md",
    "brand/voice.md",
    "strategy/objectives.md",
    "strategy/marketing-strategy.md",
    "strategy/communication-strategy.md",
    "strategy/content-pillars.md",
    "design-system/foundations.md",
    "design-system/colors.md",
    "design-system/typography.md",
    "design-system/composition.md",
    "design-system/photography.md",
    "design-system/visual-language.md",
]


def classify_context(rel_path: str) -> Dict[str, Any]:
    """
    Retorna:
      {
        "path": "...",
        "exists": bool,
        "current_state": "approved" | "draft" | "proposed" | "archived" | "missing",
        "required_state": "approved",
        "ok": bool,
      }
    """
    full = REPO_ROOT / rel_path
    if not full.exists():
        return {
            "path": rel_path,
            "exists": False,
            "current_state": "missing",
            "required_state": "approved",
            "ok": False,
        }
    fm = extract_frontmatter(full)
    state = fm.get("state", "draft")
    return {
        "path": rel_path,
        "exists": True,
        "current_state": state,
        "required_state": "approved",
        "ok": state == "approved",
    }


def build_blocking_reasons(context_results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    reasons: List[Dict[str, Any]] = []
    for c in context_results:
        if c["ok"]:
            continue
        if not c["exists"]:
            code = "CONTEXT_MISSING"
        else:
            code = "CONTEXT_NOT_APPROVED"
        reasons.append({
            "code": code,
            "path": c["path"],
            "current_state": c["current_state"],
            "required_state": c["required_state"],
        })
    return reasons


# --------------------------------------------------------------------------
# Validacao SEMANTICA do contexto canonico
# --------------------------------------------------------------------------
#
# Por que isto existe:
#   O gate CONTEXT_NOT_APPROVED apenas checa state: approved no frontmatter.
#   Ele NAO verifica que o conteudo do arquivo tem a estrutura minima exigida
#   pelo contract (ex: objectives.md precisa ter um bloco `objectives:` com
#   IDs estaveis para que o contract de content-piece resolva objective_id).
#
#   Em 2026-08-27 o E2E 36dc2275 abortou em CHECKPOINT 1 com
#   REFERENTIAL_INTEGRITY_FAILURE porque strategy/objectives.md v1 estava
#   state: approved mas sem IDs estaveis. Adicionado gate semantico para
#   impedir o mesmo modo de falha na origem.
#
# Politica:
#   - Falha semantica NAO afeta outras dimensoes (state: approved continua
#     sendo checado independentemente).
#   - Cada falha eh um blocker do tipo CONTEXT_SEMANTIC_INVALID com:
#       path, reason_code, detail.
#   - Se houver >=1 falha semantica, instance.status=blocked, build.status=blocked.

import re

OBJECTIVE_ID_RE = re.compile(r"^objective-[a-z0-9][a-z0-9-]*$")
PILLAR_ID_RE = re.compile(r"^pillar-[a-z0-9][a-z0-9-]*$")


def _extract_objectives_block(path: Path) -> List[Dict[str, Any]]:
    """
    Extrai o bloco canonico ```yaml ... objectives: ... ``` do corpo Markdown.
    Retorna a lista de objectives declarada no bloco. Lista vazia se:
      - bloco nao existir
      - parsing YAML falhar
      - bloco nao for uma lista com a chave 'objectives'
    """
    if not path.exists():
        return []
    text = path.read_text(encoding="utf-8")
    # match the fenced code block that contains "objectives:"
    m = re.search(r"```yaml\s*\n(.*?objectives:.*?)\n```", text, flags=re.DOTALL)
    if not m:
        return []
    try:
        parsed = yaml.safe_load(m.group(1))
    except Exception:
        return []
    if not isinstance(parsed, dict):
        return []
    objs = parsed.get("objectives")
    if not isinstance(objs, list):
        return []
    return objs


def _extract_pillars_block(path: Path) -> List[Dict[str, Any]]:
    """
    Extrai a lista de pillars do bloco canonico (fenced ```yaml) de
    strategy/content-pillars.md. O bloco deve mapear `pillars:` para uma lista.
    """
    if not path.exists():
        return []
    text = path.read_text(encoding="utf-8")
    m = re.search(r"```yaml\s*\n(.*?pillars:.*?)\n```", text, flags=re.DOTALL)
    if not m:
        return []
    try:
        parsed = yaml.safe_load(m.group(1))
    except Exception:
        return []
    if not isinstance(parsed, dict):
        return []
    pillars = parsed.get("pillars")
    if not isinstance(pillars, list):
        return []
    return pillars


def validate_objectives_semantics(path: Path) -> List[Dict[str, Any]]:
    """
    Para strategy/objectives.md exige:
      - >=1 objective no bloco canonico
      - cada objective tem `id` presente e nao-vazio
      - IDs unicos
      - formato de ID compativel (objective-<slug>)
    """
    failures: List[Dict[str, Any]] = []
    objs = _extract_objectives_block(path)
    if not objs:
        failures.append({
            "code": "CONTEXT_SEMANTIC_INVALID",
            "path": str(path.relative_to(REPO_ROOT)) if path.is_absolute() else str(path),
            "reason_code": "OBJECTIVES_BLOCK_MISSING",
            "detail": "strategy/objectives.md nao contem bloco ```yaml ... objectives: ... ``` com ao menos 1 objective.",
        })
        return failures
    seen: Dict[str, int] = {}
    for i, o in enumerate(objs):
        if not isinstance(o, dict):
            failures.append({
                "code": "CONTEXT_SEMANTIC_INVALID",
                "path": str(path.relative_to(REPO_ROOT)) if path.is_absolute() else str(path),
                "reason_code": "OBJECTIVE_NOT_A_MAPPING",
                "detail": f"objective na posicao {i} nao eh um mapping.",
            })
            continue
        oid = o.get("id")
        if not isinstance(oid, str) or not oid.strip():
            failures.append({
                "code": "CONTEXT_SEMANTIC_INVALID",
                "path": str(path.relative_to(REPO_ROOT)) if path.is_absolute() else str(path),
                "reason_code": "OBJECTIVE_ID_MISSING",
                "detail": f"objective na posicao {i} nao possui `id` nao-vazio.",
            })
            continue
        if not OBJECTIVE_ID_RE.match(oid):
            failures.append({
                "code": "CONTEXT_SEMANTIC_INVALID",
                "path": str(path.relative_to(REPO_ROOT)) if path.is_absolute() else str(path),
                "reason_code": "OBJECTIVE_ID_FORMAT_INVALID",
                "detail": (
                    f"objective[{i}].id='{oid}' nao casa '^objective-[a-z0-9][a-z0-9-]*$'."
                ),
            })
        if oid in seen:
            failures.append({
                "code": "CONTEXT_SEMANTIC_INVALID",
                "path": str(path.relative_to(REPO_ROOT)) if path.is_absolute() else str(path),
                "reason_code": "OBJECTIVE_ID_DUPLICATE",
                "detail": f"objective_id='{oid}' duplicado (posicoes {seen[oid]} e {i}).",
            })
        else:
            seen[oid] = i
    return failures


def validate_pillars_semantics(path: Path) -> List[Dict[str, Any]]:
    """
    Para strategy/content-pillars.md exige:
      - >=1 pillar no bloco canonico
      - cada pillar tem `pillar_id` (ou `id`) presente e nao-vazio
      - IDs unicos
      - formato compativel (pillar-<slug>)
    """
    failures: List[Dict[str, Any]] = []
    pillars = _extract_pillars_block(path)
    if not pillars:
        failures.append({
            "code": "CONTEXT_SEMANTIC_INVALID",
            "path": str(path.relative_to(REPO_ROOT)) if path.is_absolute() else str(path),
            "reason_code": "PILLARS_BLOCK_MISSING",
            "detail": "strategy/content-pillars.md nao contem bloco ```yaml ... pillars: ... ``` com ao menos 1 pillar.",
        })
        return failures
    seen: Dict[str, int] = {}
    for i, p in enumerate(pillars):
        if not isinstance(p, dict):
            failures.append({
                "code": "CONTEXT_SEMANTIC_INVALID",
                "path": str(path.relative_to(REPO_ROOT)) if path.is_absolute() else str(path),
                "reason_code": "PILLAR_NOT_A_MAPPING",
                "detail": f"pillar na posicao {i} nao eh um mapping.",
            })
            continue
        pid = p.get("pillar_id") or p.get("id")
        if not isinstance(pid, str) or not pid.strip():
            failures.append({
                "code": "CONTEXT_SEMANTIC_INVALID",
                "path": str(path.relative_to(REPO_ROOT)) if path.is_absolute() else str(path),
                "reason_code": "PILLAR_ID_MISSING",
                "detail": f"pillar na posicao {i} nao possui `pillar_id`/`id` nao-vazio.",
            })
            continue
        if not PILLAR_ID_RE.match(pid):
            failures.append({
                "code": "CONTEXT_SEMANTIC_INVALID",
                "path": str(path.relative_to(REPO_ROOT)) if path.is_absolute() else str(path),
                "reason_code": "PILLAR_ID_FORMAT_INVALID",
                "detail": f"pillar[{i}].id='{pid}' nao casa '^pillar-[a-z0-9][a-z0-9-]*$'.",
            })
        if pid in seen:
            failures.append({
                "code": "CONTEXT_SEMANTIC_INVALID",
                "path": str(path.relative_to(REPO_ROOT)) if path.is_absolute() else str(path),
                "reason_code": "PILLAR_ID_DUPLICATE",
                "detail": f"pillar_id='{pid}' duplicado (posicoes {seen[pid]} e {i}).",
            })
        else:
            seen[pid] = i
    return failures


def validate_canonical_context_semantics() -> List[Dict[str, Any]]:
    """
    Gate semantico cross-cutting. Falha independente do state: approved.
    Os arquivos validados sao SOMENTE os que tem estrutura canonica de IDs
    estaveis exigida pelo contract.
    """
    failures: List[Dict[str, Any]] = []
    failures.extend(validate_objectives_semantics(REPO_ROOT / "strategy" / "objectives.md"))
    failures.extend(validate_pillars_semantics(REPO_ROOT / "strategy" / "content-pillars.md"))
    return failures


# --------------------------------------------------------------------------
# Coleta de grants efetivos do workflow
# --------------------------------------------------------------------------

def collect_effective_grants(workflow: Dict[str, Any], period: str) -> Dict[str, Any]:
    """
    Constroi effective_grants como PROJECAO COMPILAVEL do workflow.

    IMPORTANTE (correcao de 2026-08-27 — separacao build identity x run identity):
      `{period}` eh SUBSTITUIDO porque o periodo eh um parametro compilavel do
      build (muda a periodicidade, nao muda o run). Ja `{run_id}` eh
      PRESERVADO como placeholder `{run_id}` literal: o run_id eh runtime
      identity, nao build identity. Se effective_grants entrasse no hash com
      o run_id ja substituido, dois runs identicos do mesmo build gerariam
      build_refs diferentes, o que quebra a definicao de build_ref como
      identidade do BUILD.

      O Runner (em runtime) substitui `{run_id}` nos paths antes de criar
      o working dir. Esta funcao NAO faz essa substituicao.
    """
    def sub_period(p: str) -> str:
        return p.replace("{period}", period)

    out: Dict[str, Any] = {
        "enforcement": "advisory",
        "rationale": (
            "Grants effective_grants sao uma projecao compilada do que o workflow "
            "declara. O OpenSquad Runner 0.1.15 NAO os enforca no dispatch — "
            "enforcement real depende do agente cumprir o que o skill prescreve. "
            "Quando o enforcement subir para 'enforced', este campo deve virar "
            "'enforced' e o Runner passara a validar pre-conditions de grants. "
            "Templates `{run_id}` sao preservados — substituicao eh feita em "
            "runtime pelo Runner, na build-time pelo Resolver."
        ),
        "placeholders": {
            "{run_id}": "runtime identity — substituted by Runner, not by Resolver",
            "{period}": "compile-time parameter — substituted by Resolver",
        },
        "steps": [],
        "checkpoints": [],
    }
    for step in workflow.get("steps", []):
        g = step.get("grants", {})
        out["steps"].append({
            "agent_id": step["agent_id"],
            "order": step["order"],
            "read": [sub_period(p) for p in g.get("read", [])],
            "read_complementary": [sub_period(p) for p in g.get("read_complementary", [])],
            "write": [sub_period(p) for p in g.get("write", [])],
            "tools": g.get("tools", []),
        })
    for ck in workflow.get("checkpoints", []):
        out["checkpoints"].append({
            "id": ck["id"],
            "after_step": ck["after_step"],
            "kind": ck["kind"],
            "promotes": [sub_period(p) for p in ck.get("promotes", [])],
        })
    return out


# --------------------------------------------------------------------------
# Materializacao de instance.yaml e _build/manifest.yaml
# --------------------------------------------------------------------------

def build_instance(
    blueprint: Dict[str, Any],
    workflow: Dict[str, Any],
    state_machine: Dict[str, Any],
    context_results: List[Dict[str, Any]],
    blocking_reasons: List[Dict[str, Any]],
    period: str,
    parameters: Dict[str, Any],
    semantic_validation: Dict[str, Any],
) -> Dict[str, Any]:
    status = "ready" if not blocking_reasons else "blocked"
    return {
        "instance": {
            "id": f"instance::monthly-content-planning::period::{period}",
            "blueprint_id": "monthly-content-planning",
            "blueprint_version": blueprint["version"],
            "workflow_id": workflow["id"],
            "workflow_version": workflow["version"],
            "state_machine_id": state_machine["id"],
            "state_machine_version": state_machine["version"],
            "scope_type": "period",
            "scope_id": period,
            "status": status,
            "build_ref": None,  # preenchido apos calcular o hash do manifest
            "parameters": parameters,
            "context_status": {
                "required_count": len(context_results),
                "approved_count": sum(1 for c in context_results if c["ok"]),
                "blocked_count": len(blocking_reasons),
            },
            "semantic_context_validation": semantic_validation,
            "blocking_reasons": blocking_reasons,
            "run_ref_pattern": state_machine["identity"]["run_ref_pattern"],
            # runtime: identidade de RUN, NAO de BUILD. Excluida do hash.
            "runtime": {
                "current_run_id": None,  # preenchido pelo Runner em runtime
                # Identificador do PROCESSO DE COMPILACAO que produziu este
                # instance.yaml. NAO eh identidade de run (o run eh criado pelo
                # Runner em momento posterior) e NAO participa do build_ref
                # (sub-tree `runtime` eh podado do hash). Serve apenas para
                # audit: "qual invocacao do Resolver produziu este arquivo?"
                "compilation_invocation_id": None,
            },
        }
    }


def build_manifest(
    blueprint: Dict[str, Any],
    workflow: Dict[str, Any],
    state_machine: Dict[str, Any],
    effective_grants: Dict[str, Any],
    context_results: List[Dict[str, Any]],
    blocking_reasons: List[Dict[str, Any]],
    period: str,
    parameters: Dict[str, Any],
    agent_versions: Dict[str, str],
    skill_versions: Dict[str, str],
    standard_versions: Dict[str, str],
    contracts: List[Dict[str, str]],
    registries: List[Dict[str, Any]],
    adapters: List[Dict[str, Any]],
    semantic_validation: Dict[str, Any],
) -> Dict[str, Any]:
    return {
        "build": {
            "blueprint": {
                "id": blueprint["id"],
                "version": blueprint["version"],
            },
            "workflow": {
                "id": workflow["id"],
                "version": workflow["version"],
            },
            "state_machine": {
                "id": state_machine["id"],
                "version": state_machine["version"],
            },
            "agents": [{"id": aid, "version": agent_versions[aid]} for aid in blueprint["agents"]],
            "skills": [{"id": sid, "version": skill_versions[sid]} for sid in skill_versions],
            "standards": [{"id": sid, "version": standard_versions[sid]} for sid in standard_versions],
            "contracts": contracts,
            "registries": registries,
            "adapters": adapters,
            "instance": {
                "id": f"instance::monthly-content-planning::period::{period}",
                "scope_type": "period",
                "scope_id": period,
                # NAO colocar run_id aqui — run_id eh runtime, nao build identity.
                "parameters": parameters,
            },
            "required_context": [
                {
                    "path": c["path"],
                    "required_state": c["required_state"],
                    "current_state": c["current_state"],
                    "ok": c["ok"],
                }
                for c in context_results
            ],
            "semantic_context_validation": semantic_validation,
            "effective_grants": effective_grants,
            "derived": {
                # campos EXCLUIDOS do hash serao estes
                "build_ref": None,
                "manifest_sha256": None,
            },
            "status": "ready" if not blocking_reasons else "blocked",
            "blocking_reasons": blocking_reasons,
            # runtime: identidade de RUN, NAO de BUILD. Excluida do hash.
            "runtime": {
                # Identificador do PROCESSO DE COMPILACAO que produziu este
                # manifest.yaml. NAO eh identidade de run (o run eh criado pelo
                # Runner em momento posterior) e NAO participa do build_ref.
                "compilation_invocation_id": None,
            },
        }
    }


# --------------------------------------------------------------------------
# Algoritmo de build_ref
# --------------------------------------------------------------------------

EXCLUDED_FROM_HASH = {
    ("build", "derived", "build_ref"),
    ("build", "derived", "manifest_sha256"),
    # runtime: identidade de RUN, NAO de BUILD. Excluida do hash para que
    # o mesmo build produza o mesmo build_ref independente de quem compila
    # com qual run_id.
    ("instance", "runtime"),
    ("build", "runtime"),
}


def deep_delete_keys(obj: Any, excluded: set) -> Any:
    """Remove chaves excluidas recursivamente antes do hash."""
    if isinstance(obj, dict):
        return {k: deep_delete_keys(v, excluded) for k, v in obj.items() if k not in {e[-1] for e in excluded if len(e) == 1}}
    if isinstance(obj, list):
        return [deep_delete_keys(v, excluded) for v in obj]
    return obj


def prune_by_paths(obj: Any, paths: List[Tuple[str, ...]]) -> Any:
    """Remove qualquer subtree cujo path (tuple) esteja em `paths`."""
    def _walk(node, current_path):
        if isinstance(node, dict):
            new = {}
            for k, v in node.items():
                if current_path + (k,) in paths:
                    continue
                new[k] = _walk(v, current_path + (k,))
            return new
        if isinstance(node, list):
            return [_walk(v, current_path) for v in node]
        return node
    return _walk(obj, ())


def compute_build_ref(manifest: Dict[str, Any]) -> str:
    """
    Algoritmo:
      1) Prune sub-trees EXCLUIDOS DO HASH:
         - build.derived.build_ref (auto-referencia)
         - build.derived.manifest_sha256 (auto-referencia)
         - build.runtime (identidade de RUN, nao de BUILD)
      2) JSON canonico (chaves ordenadas recursivamente, sem aliases).
      3) SHA-256 do UTF-8.
      4) Formato: build::sha256:<64 hex>

    O hash eh funcao PURA do conteudo IDENTITARIO do manifest (canonic JSON),
    NAO da forma serializada (YAML). A serializacao YAML no disco
    eh apenas uma projecao human-readable. O mesmo conteudo gera o
    mesmo hash, mesmo que a ordem de chaves no YAML varie.

    Build identity inclui: blueprint, workflow, state_machine, agents/skills/
    standards, contracts, registries, adapters, contexto canonico (state +
    semantic validation), parametros compilaveis (period, target_channels),
    effective_grants (com {run_id} preservado como placeholder, NAO substituido).

    Build identity NAO inclui: run_id, last_compiled_run_id, current_run_id,
    versao serializada (YAML), timestamps de compilacao.
    """
    pruned = prune_by_paths(manifest, [
        ("build", "derived", "build_ref"),
        ("build", "derived", "manifest_sha256"),
        ("build", "runtime"),
    ])
    canon = canonical_json(pruned)
    h = hashlib.sha256(canon.encode("utf-8")).hexdigest()
    return f"build::sha256:{h}"


# --------------------------------------------------------------------------
# IO helpers
# --------------------------------------------------------------------------

def write_yaml(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w") as f:
        yaml.safe_dump(data, f, sort_keys=False, allow_unicode=True, default_flow_style=False)


# --------------------------------------------------------------------------
# Pipeline principal do Resolver
# --------------------------------------------------------------------------

def resolve(period: str, run_id: Optional[str], parameters: Dict[str, Any], materialize: bool) -> Dict[str, Any]:
    blueprint = load_blueprint()
    workflow = load_workflow()
    state_machine = load_state_machine()

    # Validacoes estruturais do workflow (passos 7 do protocolo)
    validation = []
    for step in workflow.get("steps", []):
        for w in step.get("grants", {}).get("write", []):
            for forbidden in ("brand/", "strategy/", "design-system/"):
                if w.startswith(forbidden):
                    validation.append({"type": "FORBIDDEN_WRITE", "step": step["agent_id"], "path": w})

    # Contexto canonico
    context_results = [classify_context(p) for p in REQUIRED_READ_SET]
    blocking_reasons = build_blocking_reasons(context_results)

    # Gate semantico do contexto canonico (valido independente do state: approved).
    # Falhas sao acumuladas como blockers do tipo CONTEXT_SEMANTIC_INVALID.
    semantic_failures = validate_canonical_context_semantics()
    if semantic_failures:
        # Estende blocking_reasons para forcar status=blocked
        blocking_reasons = blocking_reasons + semantic_failures
        # Mas tambem carrega a estrutura detalhada para o manifest
        semantic_validation: Dict[str, Any] = {
            "status": "FAIL",
            "failure_count": len(semantic_failures),
            "failures": semantic_failures,
        }
    else:
        semantic_validation = {"status": "PASS", "failure_count": 0, "failures": []}

    # Versoes resolvidas
    agent_versions = {aid: load_agent(aid)["version"] for aid in blueprint["agents"]}
    skill_versions = {}
    for aid in blueprint["agents"]:
        for sid in load_agent(aid).get("invokes_skills", []):
            skill_versions[sid] = load_skill(sid)["version"]
    standard_versions = {}
    for aid in blueprint["agents"]:
        for sid in load_agent(aid).get("satisfies_standards", []):
            standard_versions[sid] = load_standard(sid).get("version", "0.1.0-experimental")

    contracts = [{"id": "content-piece.contract", "version": "0.1.0-experimental", "path": "contracts/content-piece.contract.md"}]
    registries = [
        {"id": "channels", "version": "0.1.0-experimental", "path": "registries/channels.yaml", "count": 12, "vendor_agnostic": True},
        {"id": "formats", "version": "0.1.0-experimental", "path": "registries/formats.yaml", "count": 20, "vendor_agnostic": True},
    ]
    adapters = [
        {
            "id": "opensquad",
            "version": "0.1.0-experimental",
            "target": "opensquad",
            "tested_with": "0.1.15",
            "mappings": [
                {"file": "channels.mapping.yaml", "count": 12},
                {"file": "formats.mapping.yaml", "count": 20},
            ],
        }
    ]

    effective_grants = collect_effective_grants(workflow, period)

    instance = build_instance(
        blueprint, workflow, state_machine,
        context_results, blocking_reasons, period, parameters,
        semantic_validation,
    )
    manifest = build_manifest(
        blueprint, workflow, state_machine,
        effective_grants, context_results, blocking_reasons,
        period, parameters,
        agent_versions, skill_versions, standard_versions,
        contracts, registries, adapters,
        semantic_validation,
    )

    # Audit (NAO IDENTIDADE): registra o ID do PROCESSO DE COMPILACAO que
    # produziu este instance.yaml/manifest.yaml. Util para reproducao
    # ("qual invocacao do Resolver produziu este arquivo?"), mas nao afeta
    # build_ref porque esta em sub-tree `runtime` que eh podado do hash.
    #
    # NOTA: o parametro `run_id` aqui eh o ID desta invocacao do Resolver,
    # NAO a identidade de run do Creatio OS. O Runner cria o run identity
    # em momento posterior, preenche `runtime.current_run_id`, e referencia
    # `build_ref` deste build.
    if run_id is not None:
        instance["instance"]["runtime"]["compilation_invocation_id"] = run_id
        manifest["build"]["runtime"]["compilation_invocation_id"] = run_id

    # Calcula build_ref (1a passagem) e preenche ambos
    bref = compute_build_ref(manifest)
    manifest["build"]["derived"]["build_ref"] = bref
    manifest["build"]["derived"]["manifest_sha256"] = hashlib.sha256(
        canonical_json(prune_by_paths(manifest, [
            ("build", "derived", "build_ref"),
            ("build", "derived", "manifest_sha256"),
            ("build", "runtime"),
        ])).encode("utf-8")
    ).hexdigest()
    instance["instance"]["build_ref"] = bref

    # Recalcula build_ref apos preencher derived (excluindo os campos derivados do hash)
    bref2 = compute_build_ref(manifest)
    if bref2 != bref:
        # Estabiliza: preenche com o hash canonico
        manifest["build"]["derived"]["build_ref"] = bref2
        instance["instance"]["build_ref"] = bref2

    if materialize:
        write_yaml(SQUAD_DIR / "instance.yaml", instance)
        write_yaml(SQUAD_DIR / "_build" / "manifest.yaml", manifest)

    return {
        "instance": instance,
        "manifest": manifest,
        "validation": validation,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--period", required=True)
    ap.add_argument("--run-id", default=None, help="UUID v4; se omitido, gera um novo para audit. NAO afeta build_ref (build identity x run identity).")
    ap.add_argument("--target-channels", default="", help="lista separada por virgula")
    ap.add_argument("--no-write", action="store_true", help="apenas calcula, nao escreve")
    args = ap.parse_args()

    # run_id eh OPCIONAL e serve apenas para audit. build_ref NAO muda com
    # run_id — same compile inputs + different run_id = same build_ref.
    run_id = args.run_id or os.popen("python3 -c 'import uuid; print(uuid.uuid4())'").read().strip()
    parameters = {"period": args.period, "target_channels": [c.strip() for c in args.target_channels.split(",") if c.strip()]}

    result = resolve(args.period, run_id, parameters, materialize=not args.no_write)
    print(f"status: {result['instance']['instance']['status']}")
    print(f"build_ref: {result['instance']['instance']['build_ref']}")
    print(f"compilation_invocation_id (audit, nao identidade): {result['instance']['instance']['runtime'].get('compilation_invocation_id')}")
    print(f"blocking_reasons: {len(result['instance']['instance']['blocking_reasons'])}")
    if not args.no_write:
        print(f"wrote: {SQUAD_DIR / 'instance.yaml'}")
        print(f"wrote: {SQUAD_DIR / '_build' / 'manifest.yaml'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
