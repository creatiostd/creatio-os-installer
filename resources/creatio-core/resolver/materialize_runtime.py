#!/usr/bin/env python3
"""
Materializador de runtime squad (Creatio-side).

PROPOSITO:
  O OpenSquad Runner 0.1.15 (_opensquad/core/runner.pipeline.md, .claude/skills/opensquad/SKILL.md)
  resolve paths como `squads/{name}/...` substituindo {name} LITERALMENTE pelo
  parametro <name> passado a `/opensquad run <name>`. NAO ha whitelist, registry
  ou validacao alem de "diretorio existe em squads/".

  Alem disso, o Runner NAO faz interpolacao generica de tokens `{run_id}` ou
  `{period}` em arquivos que ele consome (pipeline/steps/*.md, agents/*.agent.md,
  squad.yaml, squad-party.csv) - apenas injeta `{run_id}/` apos
  `squads/{name}/output/` (Output Path Transformation, L75, L199-202).

  Para que a materializacao de paths (substituir `{period}` e `{run_id}` em
  TODOS os arquivos que o Runner consome) chegue onde o Runner le, este script
  cria uma RUNTIME SQUAD efemera, copiando os arquivos consumidos pelo Runner
  do source compiled squad e materializando placeholders na copia.

  A runtime squad:
  - vive em `squads/runtime-{source_squad}-{short_run_id}/`
  - e um sub-diretorio regular de squads/, satisfazendo a resolucao do Runner
  - NAO altera o source compiled squad (read-only)
  - NAO altera build_ref (materializacao opera em copia)
  - NAO modifica `_opensquad/core/runner.pipeline.md`
  - Mantem build identity x run identity separados

GARANTIAS:
  - source compiled squad permanece completamente IMUTAVEL.
  - build_ref NAO eh alterado: o materializador opera em COPIA.
  - Runtime squad tem nome derivado, distinto do source.
  - Apenas arquivos que o Runner REALMENTE consome sao copiados:
    squad.yaml, squad-party.csv, agents/*.agent.md, pipeline/steps/*.md.
  - Manifest.runtime.yaml continua sendo audit snapshot Creatio-side,
    escrito no working dir, nao dentro da runtime squad.
  - `_build/`, `instance.yaml`, `output/`, `_memory/`, `state.json` NAO sao
    copiados (Runner nao consome `_build/manifest.yaml` nem `instance.yaml`).
  - IDs logicos (blueprint id, state_machine id, squad "squad:" field) sao
    PRESERVADOS na copia - sao referencias semanticas, nao paths de Runner.

USO:
  python3 _creatio-core/resolver/materialize_runtime.py \\
    --period 2026-09 \\
    --build-ref build::sha256:ec632935... \\
    --run-id aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa

OUTPUT:
  - Runtime squad em squads/runtime-monthly-content-planning-aaaaaaaa/
  - Working dir criado em projects/monthly-planning/2026-09/_working/aaaaaaaa-.../
  - manifest.runtime.yaml (audit snapshot) escrito no working dir
  - Comando invocavel: /opensquad run runtime-monthly-content-planning-aaaaaaaa
"""

import argparse
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Any, Dict, List, Tuple

import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]
SQUAD_DIR = REPO_ROOT / "squads" / "monthly-content-planning"

RUN_ID_PLACEHOLDER = "{run_id}"
PERIOD_PLACEHOLDER = "{period}"

# Regex para encontrar placeholders (case-sensitive, exatamente como estao nos source files).
RE_RUN_ID = re.compile(r"\{run_id\}")
RE_PERIOD = re.compile(r"\{period\}")

# Tokens (placeholders) que o Runner NAO resolve em arquivos que consome.
# DEVEM ser materializados na runtime squad.
# Lista: nomes exatos de placeholders a substituir.
RUNTIME_TOKENS = {
    RUN_ID_PLACEHOLDER: "run_id",
    PERIOD_PLACEHOLDER: "period",
}

# Arquivos que o Runner REALMENTE consome (verificado por
# _opensquad/core/runner.pipeline.md e .claude/skills/opensquad/SKILL.md).
# Estes sao os unicos copiados para a runtime squad.
RUNNER_CONSUMED_FILES: List[str] = [
    "squad.yaml",
    "squad-party.csv",
    "agents/*.agent.md",
    "pipeline/steps/*.md",
]


def materialize_text(text: str, run_id: str, period: str) -> str:
    """
    Substitui {run_id} e {period} em qualquer string.
    Idempotente: re-aplicar nao causa duplicacao.
    """
    out = text
    for token, value in (
        (RUN_ID_PLACEHOLDER, run_id),
        (PERIOD_PLACEHOLDER, period),
    ):
        out = out.replace(token, value)
    return out


def classify_references(text: str) -> Dict[str, List[Tuple[int, str, str]]]:
    """
    Classifica todas as ocorrencias de 'monthly-content-planning' em uma string.
    Retorna dict com categorias:
      - SOURCE_IDENTITY: comentario ou path NAO relacionado a resolucao Runner
      - MUST_REWRITE_RUNTIME_NAME: id de squad ou code: que casa com diretorio
      - SAFE_LOGICAL_REFERENCE: id logico de blueprint/state-machine
    """
    result: Dict[str, List[Tuple[int, str, str]]] = {
        "SOURCE_IDENTITY": [],
        "MUST_REWRITE_RUNTIME_NAME": [],
        "SAFE_LOGICAL_REFERENCE": [],
    }
    for lineno, line in enumerate(text.splitlines(), 1):
        if "monthly-content-planning" not in line:
            continue
        stripped = line.strip()
        # Comentario puro (comeca com #)
        if stripped.startswith("#"):
            result["SOURCE_IDENTITY"].append((lineno, "comment", line))
            continue
        # code: "..." no squad.yaml
        if re.search(r'\bcode\s*:\s*"?[^"]*monthly-content-planning', line):
            result["MUST_REWRITE_RUNTIME_NAME"].append((lineno, "squad.code", line))
            continue
        # id: "squads/monthly-content-planning/..." (path-prefixed)
        if re.search(r'\bid\s*:\s*"?squads/monthly-content-planning', line):
            result["MUST_REWRITE_RUNTIME_NAME"].append((lineno, "agent.id.path", line))
            continue
        # state_machine_ref: "_creatio-core/state-machines/monthly-content-planning..."
        if "_creatio-core/" in line:
            result["SAFE_LOGICAL_REFERENCE"].append((lineno, "state_machine_or_core_ref", line))
            continue
        # blueprint: { id: "monthly-content-planning" ... }
        if re.search(r'\bblueprint\s*:', line) or re.search(r'id\s*:\s*"?monthly-content-planning', line):
            result["SAFE_LOGICAL_REFERENCE"].append((lineno, "blueprint_id", line))
            continue
        # squad: "monthly-content-planning" (logical squad name, not path)
        if re.search(r'\bsquad\s*:\s*"?monthly-content-planning', line):
            result["SAFE_LOGICAL_REFERENCE"].append((lineno, "squad.logical", line))
            continue
        # Fallback: contexto nao reconhecido - tratar como SOURCE_IDENTITY
        result["SOURCE_IDENTITY"].append((lineno, "fallback", line))
    return result


def rewrite_text(text: str, source_squad_name: str, runtime_squad_name: str) -> str:
    """
    Reescreve a string substituindo apenas MUST_REWRITE_RUNTIME_NAME.
    Mantem SAFE_LOGICAL_REFERENCE (blueprint id, state_machine id) intacto.
    """
    out_lines = []
    for line in text.splitlines("\n"):
        # code: "monthly-content-planning" -> code: "runtime-monthly-content-planning-..."
        line = re.sub(
            r'(\bcode\s*:\s*")monthly-content-planning(")',
            rf'\g<1>{runtime_squad_name}\g<2>',
            line,
        )
        # id: "squads/monthly-content-planning/agents/..." -> id: "squads/runtime-.../agents/..."
        line = re.sub(
            r'(\bid\s*:\s*")squads/monthly-content-planning(/[^"]*)',
            rf'\g<1>squads/{runtime_squad_name}\g<2>',
            line,
        )
        out_lines.append(line)
    return "\n".join(out_lines)


def materialize_file_content(
    text: str, run_id: str, period: str, source_squad_name: str, runtime_squad_name: str
) -> str:
    """
    Aplica as duas transformacoes em ordem:
      1. rewrite_text: reescreve MUST_REWRITE_RUNTIME_NAME
      2. materialize_text: substitui {run_id} e {period} em paths
    """
    rewritten = rewrite_text(text, source_squad_name, runtime_squad_name)
    materialized = materialize_text(rewritten, run_id, period)
    return materialized


def copy_runner_inputs(
    source_squad_dir: Path,
    runtime_squad_dir: Path,
    run_id: str,
    period: str,
    source_squad_name: str,
    runtime_squad_name: str,
    verbose: bool = False,
) -> Dict[str, Any]:
    """
    Copia os arquivos consumidos pelo Runner do source para a runtime squad,
    aplicando as transformacoes.
    Retorna relatorio de substituicoes.
    """
    report: Dict[str, Any] = {
        "files_copied": [],
        "files_skipped": [],
        "placeholders_substituted": {"{run_id}": 0, "{period}": 0},
        "must_rewrite_substitutions": 0,
    }

    # squad.yaml (top-level)
    src = source_squad_dir / "squad.yaml"
    dst = runtime_squad_dir / "squad.yaml"
    if src.exists():
        text = src.read_text()
        new_text = materialize_file_content(
            text, run_id, period, source_squad_name, runtime_squad_name
        )
        dst.write_text(new_text)
        report["files_copied"].append("squad.yaml")
        report["placeholders_substituted"]["{run_id}"] += new_text.count(run_id) - text.count(run_id)
        report["placeholders_substituted"]["{period}"] += new_text.count(period) - text.count(period)

    # squad-party.csv
    src = source_squad_dir / "squad-party.csv"
    dst = runtime_squad_dir / "squad-party.csv"
    if src.exists():
        text = src.read_text()
        new_text = materialize_file_content(
            text, run_id, period, source_squad_name, runtime_squad_name
        )
        dst.write_text(new_text)
        report["files_copied"].append("squad-party.csv")

    # agents/*.agent.md
    agents_dir = source_squad_dir / "agents"
    runtime_agents = runtime_squad_dir / "agents"
    runtime_agents.mkdir(parents=True, exist_ok=True)
    if agents_dir.exists():
        for src_file in sorted(agents_dir.glob("*.agent.md")):
            text = src_file.read_text()
            new_text = materialize_file_content(
                text, run_id, period, source_squad_name, runtime_squad_name
            )
            dst_file = runtime_agents / src_file.name
            dst_file.write_text(new_text)
            report["files_copied"].append(f"agents/{src_file.name}")

    # pipeline/steps/*.md
    steps_dir = source_squad_dir / "pipeline" / "steps"
    runtime_steps = runtime_squad_dir / "pipeline" / "steps"
    runtime_steps.mkdir(parents=True, exist_ok=True)
    if steps_dir.exists():
        for src_file in sorted(steps_dir.glob("*.md")):
            text = src_file.read_text()
            new_text = materialize_file_content(
                text, run_id, period, source_squad_name, runtime_squad_name
            )
            dst_file = runtime_steps / src_file.name
            dst_file.write_text(new_text)
            report["files_copied"].append(f"pipeline/steps/{src_file.name}")

    return report


def build_runtime_manifest(
    source_squad_name: str,
    runtime_squad_name: str,
    run_id: str,
    period: str,
    build_ref: str,
) -> Dict[str, Any]:
    """
    Constroi o audit snapshot manifest.runtime.yaml.
    NAO eh consumido pelo Runner - vive em projects/.../working/{run_id}/.
    """
    return {
        "runtime": {
            "run_id": run_id,
            "run_ref": f"run::period::{period}::{run_id}",
            "source_squad": source_squad_name,
            "runtime_squad": runtime_squad_name,
            "build_ref": build_ref,
            "materialized_at": None,  # preenchido pelo caller
        }
    }


def verify_build_ref(manifest_path: Path, expected_build_ref: str) -> None:
    """Verifica que o build_ref do source manifest bate com o esperado."""
    if not manifest_path.exists():
        sys.exit(f"ERROR: manifest not found: {manifest_path}")
    with open(manifest_path) as f:
        manifest = yaml.safe_load(f)
    actual = manifest.get("build", {}).get("derived", {}).get("build_ref")
    if actual != expected_build_ref:
        sys.exit(
            f"ERROR: build_ref mismatch.\n"
            f"  expected: {expected_build_ref}\n"
            f"  actual:   {actual}\n"
            f"  Recompile via _creatio-core/resolver/resolve.py antes de materializar."
        )


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--period", required=True)
    ap.add_argument("--build-ref", required=True, help="build_ref esperado (validacao)")
    ap.add_argument("--run-id", required=True, help="UUID v4 para este run")
    ap.add_argument("--source-squad", default="monthly-content-planning")
    ap.add_argument("--no-write", action="store_true")
    args = ap.parse_args()

    # 1) Verify build_ref no source manifest
    manifest_path = SQUAD_DIR / "_build" / "manifest.yaml"
    verify_build_ref(manifest_path, args.build_ref)

    # 2) Calcular nome da runtime squad
    short_run_id = args.run_id.split("-")[0]
    source_squad_name = args.source_squad
    runtime_squad_name = f"runtime-{source_squad_name}-{short_run_id}"
    runtime_squad_dir = REPO_ROOT / "squads" / runtime_squad_name

    if runtime_squad_dir.exists() and not args.no_write:
        sys.exit(
            f"ERROR: runtime squad already exists: {runtime_squad_dir}\n"
            f"  Refusing to overwrite. Remove it manually if intentional."
        )

    # 3) Working dir (audit)
    working_dir = REPO_ROOT / "projects" / "monthly-planning" / args.period / "_working" / args.run_id

    # 4) Materialize (com --no-write, apenas calcula paths)
    if not args.no_write:
        runtime_squad_dir.mkdir(parents=True, exist_ok=True)
        report = copy_runner_inputs(
            SQUAD_DIR,
            runtime_squad_dir,
            args.run_id,
            args.period,
            source_squad_name,
            runtime_squad_name,
        )
    else:
        # Modo dry: simular sem criar nada
        report = {"files_copied": [], "placeholders_substituted": {"{run_id}": 0, "{period}": 0}, "must_rewrite_substitutions": 0}

    # 5) Build audit manifest
    import datetime
    audit = build_runtime_manifest(
        source_squad_name, runtime_squad_name, args.run_id, args.period, args.build_ref
    )
    if not args.no_write:
        audit["runtime"]["materialized_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z")
        working_dir.mkdir(parents=True, exist_ok=True)
        out_path = working_dir / "manifest.runtime.yaml"
        with open(out_path, "w") as f:
            yaml.safe_dump(audit, f, sort_keys=False, allow_unicode=True, default_flow_style=False)

    # Report
    print(f"build_ref: {args.build_ref}")
    print(f"run_id: {args.run_id}")
    print(f"source_squad: {source_squad_name}")
    print(f"runtime_squad: {runtime_squad_name}")
    print(f"runtime_squad_dir: {runtime_squad_dir.relative_to(REPO_ROOT)}")
    print(f"working_dir: {working_dir.relative_to(REPO_ROOT)}")
    if not args.no_write:
        print(f"files_copied: {len(report['files_copied'])}")
        for f in report["files_copied"]:
            print(f"  - {f}")
        print(f"audit_manifest: {(working_dir / 'manifest.runtime.yaml').relative_to(REPO_ROOT)}")
        print(f"invoke: /opensquad run {runtime_squad_name}")
    else:
        print("(dry-run: nothing written)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
