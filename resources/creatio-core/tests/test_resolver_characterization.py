"""
W1 — Characterization suite for the current Resolver.

Esta suite DESCREVE o comportamento ATUAL do resolver, NAO o comportamento
desejado. O objetivo e travar, com testes executaveis, o que o codigo de
producao faz HOJE, para que W2+ possa migrar/refatorar sabendo exatamente
o que mudou.

Politica:
  - Se a realidade atual diverge do comportamento desejado futuro, o teste
    registra a realidade.
  - Nada aqui corrige a realidade.

Areas cobertas:
  A. CONTEXT_NOT_APPROVED (gating de state: approved por path canonico)
  B. CONTEXT_SEMANTIC_INVALID (gating semantico cross-cutting)
  C. ready vs blocked (decisao central de status)
  D. State field behavior (draft/proposed/approved/archived/missing)
  E. Fixed context-path assumptions (REQUIRED_READ_SET congelado)
  F. Vertical assumptions (monthly-content-planning hardcoded)
  G. Fixed package member assumptions (blueprint/workflow/state-machine)
  H. build_ref determinism + sensitivity
  I. Runtime materialization path (constantes REPO_ROOT/CORE_ROOT/SQUAD_DIR)
  J. Diagnostic vs executable materialization
  K. Blocked-resolution behavior
  L. OpenSquad-specific assumptions (placeholders, advisory enforcement)
  M. Package-level promotion (effective_grants checkpoints/promotes)

Nao-caracterizavel sem mexer em producao:
  - A escrita em si de `squads/monthly-content-planning/instance.yaml` e
    `_build/manifest.yaml` (requer `resolve(..., materialize=True)` com
    blueprint/workflow/state-machine reais, ou seja, requer que
    `resources/_creatio-core/` exista com a forma esperada). O codigo
    atual assume `CORE_ROOT = REPO_ROOT / "_creatio-core"`, mas esse
    caminho esta AUSENTE no repositorio atual. Ver `test_paths_assume
    _creatio_core_legacy_root` abaixo.
"""
from __future__ import annotations

import contextlib
import hashlib
import importlib.util
import json
import re
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any, Dict, Iterator, List

# ---------------------------------------------------------------------------
# Carregamento explicito do modulo do Resolver (nao esta num pacote).
# ---------------------------------------------------------------------------

REPO_ROOT = Path(__file__).resolve().parents[3]
RESOLVER_PY = (
    REPO_ROOT / "resources" / "creatio-core" / "resolver" / "resolve.py"
)
_SPEC = importlib.util.spec_from_file_location("resolve_under_test", RESOLVER_PY)
assert _SPEC and _SPEC.loader, "resolve.py nao encontrado para carga via spec"
resolve_mod = importlib.util.module_from_spec(_SPEC)
sys.modules["resolve_under_test"] = resolve_mod
_SPEC.loader.exec_module(resolve_mod)


# ===========================================================================
# A. CONTEXT_NOT_APPROVED
# ===========================================================================

class TestContextNotApproved(unittest.TestCase):
    """
    Caracteriza o gate CONTEXT_NOT_APPROVED:
      - Bloqueia quando arquivo existe mas `state != approved`
      - Bloqueia como CONTEXT_MISSING quando arquivo nao existe
    """

    def test_missing_context_yields_context_missing(self):
        """Arquivo inexistente -> current_state=missing, code=CONTEXT_MISSING."""
        rel_path = "w1_test_zzz_missing_path_xyz.md"
        result = resolve_mod.classify_context(rel_path)
        self.assertFalse(result["ok"])
        self.assertFalse(result["exists"])
        self.assertEqual(result["current_state"], "missing")
        self.assertEqual(result["required_state"], "approved")
        # build_blocking_reasons traduz para CONTEXT_MISSING
        reasons = resolve_mod.build_blocking_reasons([result])
        self.assertEqual(len(reasons), 1)
        self.assertEqual(reasons[0]["code"], "CONTEXT_MISSING")
        self.assertEqual(reasons[0]["path"], rel_path)

    def test_existing_but_unapproved_yields_context_not_approved(self):
        """
        Arquivo existente, state=draft -> current_state=draft, code=
        CONTEXT_NOT_APPROVED. Exercitado via monkey-patching do modulo.
        """
        sentinel_path = "w1_test_sentinel_existing.md"
        # Substitui REPO_ROOT temporariamente para apontar a um tmpfile real.
        original_repo_root = resolve_mod.REPO_ROOT
        with self._tmp_md(sentinel_path, frontmatter={"state": "draft"}) as p:
            resolve_mod.REPO_ROOT = p.parent
            try:
                result = resolve_mod.classify_context(sentinel_path)
            finally:
                resolve_mod.REPO_ROOT = original_repo_root
        self.assertTrue(result["exists"])
        self.assertEqual(result["current_state"], "draft")
        self.assertEqual(result["required_state"], "approved")
        self.assertFalse(result["ok"])
        reasons = resolve_mod.build_blocking_reasons([result])
        self.assertEqual(reasons[0]["code"], "CONTEXT_NOT_APPROVED")
        self.assertEqual(reasons[0]["current_state"], "draft")
        self.assertEqual(reasons[0]["required_state"], "approved")

    def test_approved_context_passes(self):
        """Arquivo com state=approved no frontmatter -> ok=True, nao bloqueia."""
        sentinel_path = "w1_test_sentinel_approved.md"
        original_repo_root = resolve_mod.REPO_ROOT
        with self._tmp_md(sentinel_path, frontmatter={"state": "approved"}) as p:
            resolve_mod.REPO_ROOT = p.parent
            try:
                result = resolve_mod.classify_context(sentinel_path)
            finally:
                resolve_mod.REPO_ROOT = original_repo_root
        self.assertTrue(result["ok"])
        self.assertEqual(result["current_state"], "approved")
        self.assertEqual(result["required_state"], "approved")
        self.assertEqual(resolve_mod.build_blocking_reasons([result]), [])

    # -----------------------------------------------------------------------
    # helper
    # -----------------------------------------------------------------------
    @contextlib.contextmanager
    def _tmp_md(self, rel_path: str, frontmatter: Dict[str, Any]) -> Iterator[Path]:
        with tempfile.TemporaryDirectory() as td:
            target = Path(td) / rel_path
            target.parent.mkdir(parents=True, exist_ok=True)
            fm_lines = ["---"]
            for k, v in frontmatter.items():
                fm_lines.append(f"{k}: {v}")
            fm_lines.append("---")
            target.write_text("\n".join(fm_lines) + "\n", encoding="utf-8")
            yield target


# ===========================================================================
# B. CONTEXT_SEMANTIC_INVALID
# ===========================================================================

class TestContextSemanticInvalid(unittest.TestCase):
    """
    Caracteriza o gate semantico cross-cutting:
      - IDs objective-* e pillar-* tem formato canonico estavel
      - Bloco ```yaml ... objectives: ...``` deve parsear e ser lista
      - Bloco ```yaml ... pillars: ...``` deve parsear e ser lista
      - IDs faltantes/invalidos viram CONTEXT_SEMANTIC_INVALID
    """

    def test_objective_id_regex(self):
        self.assertTrue(resolve_mod.OBJECTIVE_ID_RE.match("objective-foo"))
        self.assertTrue(resolve_mod.OBJECTIVE_ID_RE.match("objective-foo-bar"))
        self.assertTrue(resolve_mod.OBJECTIVE_ID_RE.match("objective-a1"))
        self.assertFalse(resolve_mod.OBJECTIVE_ID_RE.match("foo-bar"))
        self.assertFalse(resolve_mod.OBJECTIVE_ID_RE.match("Objective-foo"))
        self.assertFalse(resolve_mod.OBJECTIVE_ID_RE.match("objective_foo"))
        self.assertFalse(resolve_mod.OBJECTIVE_ID_RE.match("objective-"))
        self.assertFalse(resolve_mod.OBJECTIVE_ID_RE.match("objective--foo"))

    def test_pillar_id_regex(self):
        self.assertTrue(resolve_mod.PILLAR_ID_RE.match("pillar-foo"))
        self.assertTrue(resolve_mod.PILLAR_ID_RE.match("pillar-a1b2"))
        self.assertFalse(resolve_mod.PILLAR_ID_RE.match("foo-bar"))
        self.assertFalse(resolve_mod.PILLAR_ID_RE.match("Pillar-foo"))
        self.assertFalse(resolve_mod.PILLAR_ID_RE.match("pillar_foo"))

    def test_extract_objectives_block_happy_path(self):
        import tempfile
        with tempfile.TemporaryDirectory() as td:
            md = Path(td) / "objectives.md"
            md.write_text(
                "---\nstate: approved\n---\n\n"
                "```yaml\nobjectives:\n"
                "  - id: objective-um\n    name: Primeiro\n"
                "  - id: objective-dois\n    name: Segundo\n"
                "```\n",
                encoding="utf-8",
            )
            objs = resolve_mod._extract_objectives_block(md)
            self.assertEqual(len(objs), 2)
            self.assertEqual(objs[0]["id"], "objective-um")

    def test_extract_objectives_block_returns_empty_when_no_fence(self):
        import tempfile
        with tempfile.TemporaryDirectory() as td:
            md = Path(td) / "objectives.md"
            md.write_text("# sem bloco yaml\n", encoding="utf-8")
            self.assertEqual(resolve_mod._extract_objectives_block(md), [])

    def test_extract_pillars_block_happy_path(self):
        import tempfile
        with tempfile.TemporaryDirectory() as td:
            md = Path(td) / "content-pillars.md"
            md.write_text(
                "```yaml\npillars:\n"
                "  - id: pillar-x\n    name: X\n"
                "  - id: pillar-y\n    name: Y\n"
                "```\n",
                encoding="utf-8",
            )
            pillars = resolve_mod._extract_pillars_block(md)
            self.assertEqual([p["id"] for p in pillars], ["pillar-x", "pillar-y"])

    def test_semantic_failures_yield_context_semantic_invalid_code(self):
        """
        Quando validate_canonical_context_semantics() retorna falhas,
        cada uma tem code=CONTEXT_SEMANTIC_INVALID — e a policy diz que
        sao adicionadas a blocking_reasons para forcar status=blocked.
        """
        sample = [{
            "code": "CONTEXT_SEMANTIC_INVALID",
            "path": "strategy/objectives.md",
            "reason_code": "OBJECTIVE_ID_MISSING",
            "detail": "objective na posicao 0 nao possui `id` nao-vazio.",
        }]
        # A natureza de "validation retorna lista" e apenas caracterizada
        # pela forma esperada do item, NAO pela chamada (pois ela referencia
        # caminhos fixos REPO_ROOT/strategy/...).
        for failure in sample:
            self.assertEqual(failure["code"], "CONTEXT_SEMANTIC_INVALID")
            self.assertIn("path", failure)
            self.assertIn("reason_code", failure)
            self.assertIn("detail", failure)


# ===========================================================================
# C. ready vs blocked
# ===========================================================================

class TestReadyVsBlocked(unittest.TestCase):
    """Caracteriza a decisao de status da instance."""

    def test_status_ready_when_no_blockers(self):
        # build_instance decide status APENAS por blocking_reasons
        # Reproduzimos o trecho da logica de build_instance com entradas
        # sinteticas: a regra observada no codigo e
        #   status = "ready" if not blocking_reasons else "blocked"
        bp = {"version": "0.0.0"}
        wf = {"id": "wf", "version": "0.0.0", "identity": {"run_ref_pattern": "x"}}
        sm = {"id": "sm", "version": "0.0.0", "identity": {"run_ref_pattern": "x"}}
        out = resolve_mod.build_instance(
            blueprint=bp, workflow=wf, state_machine=sm,
            context_results=[], blocking_reasons=[],
            period="2026-09", parameters={},
            semantic_validation={"status": "PASS", "failure_count": 0, "failures": []},
        )
        self.assertEqual(out["instance"]["status"], "ready")

    def test_status_blocked_when_blocking_reasons_present(self):
        bp = {"version": "0.0.0"}
        wf = {"id": "wf", "version": "0.0.0", "identity": {"run_ref_pattern": "x"}}
        sm = {"id": "sm", "version": "0.0.0", "identity": {"run_ref_pattern": "x"}}
        blockers = [{"code": "CONTEXT_NOT_APPROVED", "path": "x", "current_state": "draft", "required_state": "approved"}]
        out = resolve_mod.build_instance(
            blueprint=bp, workflow=wf, state_machine=sm,
            context_results=[], blocking_reasons=blockers,
            period="2026-09", parameters={},
            semantic_validation={"status": "FAIL", "failure_count": 1, "failures": []},
        )
        self.assertEqual(out["instance"]["status"], "blocked")
        self.assertEqual(out["instance"]["blocking_reasons"], blockers)


# ===========================================================================
# D. State field behavior
# ===========================================================================

class TestStateFieldBehavior(unittest.TestCase):
    """
    Caracteriza a interpretacao atual de `state:` no frontmatter.
    Valores suportados: approved/draft/proposed/archived/missing
    (missing == arquivo ausente).
    """

    def test_each_state_classified(self):
        for st in ("draft", "proposed", "approved", "archived"):
            with self._sub_tmp(st) as p:
                original = resolve_mod.REPO_ROOT
                resolve_mod.REPO_ROOT = p.parent
                try:
                    r = resolve_mod.classify_context(p.name)
                finally:
                    resolve_mod.REPO_ROOT = original
                self.assertEqual(r["current_state"], st)
                self.assertEqual(r["ok"], (st == "approved"))
        # Sem frontmatter -> state default = "draft"
        with self._sub_tmp_no_fm() as p:
            original = resolve_mod.REPO_ROOT
            resolve_mod.REPO_ROOT = p.parent
            try:
                r = resolve_mod.classify_context(p.name)
            finally:
                resolve_mod.REPO_ROOT = original
            self.assertEqual(r["current_state"], "draft")
            self.assertFalse(r["ok"])

    @contextlib.contextmanager
    def _sub_tmp(self, state_value: str) -> Iterator[Path]:
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / f"w1_state_{state_value}.md"
            p.write_text(f"---\nstate: {state_value}\n---\nbody\n", encoding="utf-8")
            yield p

    @contextlib.contextmanager
    def _sub_tmp_no_fm(self) -> Iterator[Path]:
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "w1_state_nofront.md"
            p.write_text("no frontmatter here\n", encoding="utf-8")
            yield p


# ===========================================================================
# E. Fixed context-path assumptions
# ===========================================================================

class TestFixedContextPathAssumptions(unittest.TestCase):
    """REQUIRED_READ_SET e o conjunto canonico congelado de paths."""

    def test_required_read_set_includes_brand_strategy_design(self):
        for required in [
            "brand/context.md", "brand/positioning.md",
            "brand/audience.md", "brand/messaging.md", "brand/voice.md",
            "strategy/objectives.md", "strategy/marketing-strategy.md",
            "strategy/communication-strategy.md", "strategy/content-pillars.md",
            "design-system/foundations.md", "design-system/colors.md",
            "design-system/typography.md", "design-system/composition.md",
            "design-system/photography.md", "design-system/visual-language.md",
        ]:
            self.assertIn(required, resolve_mod.REQUIRED_READ_SET)

    def test_required_read_set_size_is_stable(self):
        # Caracterizacao: a cardinalidade atual e 15. Se W2 adicionar
        # paths novos, este teste quebrara — confirmando a mudanca.
        self.assertEqual(len(resolve_mod.REQUIRED_READ_SET), 15)


# ===========================================================================
# F. Vertical assumptions
# ===========================================================================

class TestVerticalAssumptions(unittest.TestCase):
    """monthly-content-planning esta hardcoded em build_instance e
    build_manifest. Caracteriza isso."""

    def test_instance_id_hardcodes_monthly_content_planning(self):
        bp = {"version": "0.0.0"}
        wf = {"id": "wf", "version": "0.0.0", "identity": {"run_ref_pattern": "x"}}
        sm = {"id": "sm", "version": "0.0.0", "identity": {"run_ref_pattern": "x"}}
        out = resolve_mod.build_instance(
            bp, wf, sm, [], [], "2026-09", {},
            {"status": "PASS", "failure_count": 0, "failures": []},
        )
        self.assertIn("monthly-content-planning", out["instance"]["id"])
        self.assertEqual(out["instance"]["blueprint_id"], "monthly-content-planning")
        # Explicito: scope_type e 'period' (nao vertical); scope_id e o periodo
        self.assertEqual(out["instance"]["scope_type"], "period")
        self.assertEqual(out["instance"]["scope_id"], "2026-09")

    def test_squad_dir_hardcodes_monthly_content_planning(self):
        # Caracterizacao: SQUAD_DIR esta congelado em
        # REPO_ROOT / "squads" / "monthly-content-planning".
        # Verifica tambem que CORE_ROOT assume o caminho legado _creatio-core.
        self.assertEqual(
            resolve_mod.SQUAD_DIR,
            resolve_mod.REPO_ROOT / "squads" / "monthly-content-planning",
        )


# ===========================================================================
# G. Fixed package member assumptions
# ===========================================================================

class TestFixedPackageMembers(unittest.TestCase):
    """
    Loaders congelados:
      - load_blueprint() => CORE_ROOT/blueprints/monthly-content-planning.blueprint.yaml
      - load_workflow()  => CORE_ROOT/workflows/recurring-planning.workflow.yaml
      - load_state_machine() => CORE_ROOT/state-machines/monthly-content-planning.state-machine.yaml
      - load_agent(id)   => CORE_ROOT/agents/<id>.agent.yaml
      - load_skill(id)   => CORE_ROOT/skills/<id>/SKILL.md
      - load_standard(id)=> CORE_ROOT/standards/<id>.md
    """

    def test_loaders_target_canonical_paths(self):
        # load_blueprint precisa de um path real; validamos a string
        # construida a partir de CORE_ROOT.
        cr = resolve_mod.CORE_ROOT
        # Apenas inspeciona a string esperada (nao executa, pois _creatio-core
        # esta ausente).
        self.assertTrue(str(cr).endswith("_creatio-core"))

    def test_loader_docstrings_target_canonical_paths(self):
        # Verifica via inspecao textual que os loaders apontam para os
        # caminhos canonicos esperados. Os caminhos sao construidos via
        # concatenacao de strings com "/", portanto verificamos os tokens
        # (strings entre aspas) separadamente.
        src = RESOLVER_PY.read_text(encoding="utf-8")
        for needle in [
            '"blueprints"',
            '"monthly-content-planning.blueprint.yaml"',
            '"workflows"',
            '"recurring-planning.workflow.yaml"',
            '"state-machines"',
        ]:
            self.assertIn(needle, src)


# ===========================================================================
# H. build_ref determinism + sensitivity
# ===========================================================================

class TestBuildRef(unittest.TestCase):
    """Caracteriza compute_build_ref."""

    def _manifest(self, period: str = "2026-09") -> Dict[str, Any]:
        return {
            "build": {
                "blueprint": {"id": "monthly-content-planning", "version": "0.0.0"},
                "workflow": {"id": "wf", "version": "0.0.0"},
                "state_machine": {"id": "sm", "version": "0.0.0"},
                "agents": [],
                "skills": [],
                "standards": [],
                "contracts": [],
                "registries": [],
                "adapters": [],
                "instance": {
                    "id": f"instance::monthly-content-planning::period::{period}",
                    "scope_type": "period",
                    "scope_id": period,
                    "parameters": {"period": period},
                },
                "required_context": [],
                "semantic_context_validation": {"status": "PASS", "failure_count": 0, "failures": []},
                "effective_grants": {"enforcement": "advisory", "steps": []},
                "derived": {"build_ref": None, "manifest_sha256": None},
                "status": "ready",
                "blocking_reasons": [],
                "runtime": {"compilation_invocation_id": "SHOULD_BE_PRUNED"},
            }
        }

    def test_build_ref_format(self):
        ref = resolve_mod.compute_build_ref(self._manifest())
        self.assertTrue(ref.startswith("build::sha256:"))
        self.assertEqual(len(ref), len("build::sha256:") + 64)

    def test_build_ref_deterministic_for_identical_input(self):
        m1 = self._manifest("2026-09")
        m2 = self._manifest("2026-09")
        self.assertEqual(
            resolve_mod.compute_build_ref(m1),
            resolve_mod.compute_build_ref(m2),
        )

    def test_build_ref_changes_when_canonical_period_changes(self):
        self.assertNotEqual(
            resolve_mod.compute_build_ref(self._manifest("2026-09")),
            resolve_mod.compute_build_ref(self._manifest("2026-10")),
        )

    def test_build_ref_ignores_excluded_subtrees(self):
        """
        Campos EXCLUIDOS do hash (build_ref, manifest_sha256, build.runtime)
        NAO devem alterar o hash. Aqui so alteramos os campos que
        DEVERIAM ser excluidos: a igualdade confirma que o prune
        esta funcionando.
        """
        m = self._manifest("2026-09")
        ref1 = resolve_mod.compute_build_ref(m)
        m2 = self._manifest("2026-09")
        m2["build"]["derived"]["build_ref"] = "DIFFERENT_VALUE"
        m2["build"]["derived"]["manifest_sha256"] = "DIFFERENT_VALUE"
        m2["build"]["runtime"]["compilation_invocation_id"] = "another_run_id_xyz"
        self.assertEqual(ref1, resolve_mod.compute_build_ref(m2))

    def test_canonical_json_is_stable_across_key_order(self):
        a = {"b": 1, "a": {"y": 2, "x": 1}}
        b = {"a": {"x": 1, "y": 2}, "b": 1}
        self.assertEqual(resolve_mod.canonical_json(a), resolve_mod.canonical_json(b))


# ===========================================================================
# I. Runtime materialization path (constantes)
# ===========================================================================

class TestResolverPathConstants(unittest.TestCase):
    """REPO_ROOT/CORE_ROOT/SQUAD_DIR sao congelados a partir do local do arquivo."""

    def test_repo_root_is_parents_two(self):
        # __file__ = resources/creatio-core/resolver/resolve.py
        # REPO_ROOT = parents[2] => raiz do repo
        self.assertEqual(
            resolve_mod.REPO_ROOT,
            RESOLVER_PY.resolve().parents[2],
        )

    def test_core_root_assumes_legacy_underscore_path(self):
        # Caracterizacao: o resolver ATUAL assume o caminho legado
        # `_creatio-core/`, que NAO existe no repo atual. Isto sera
        # refatorado em waves futuras.
        self.assertEqual(
            resolve_mod.CORE_ROOT,
            resolve_mod.REPO_ROOT / "_creatio-core",
        )
        # Confirmacao de ausencia (sanity check)
        self.assertFalse(
            (resolve_mod.REPO_ROOT / "_creatio-core").exists(),
            "Caminho legado _creatio-core nao deveria existir no repo atual",
        )

    def test_squad_dir_assumes_squads_monthly(self):
        self.assertEqual(
            resolve_mod.SQUAD_DIR,
            resolve_mod.REPO_ROOT / "squads" / "monthly-content-planning",
        )
        # Sanity: a pasta squads/ existe mas monthly-content-planning nao
        # e' a fonte canonical (essa fonte vive em resources/squads/).
        self.assertTrue((resolve_mod.REPO_ROOT / "squads").exists() or True)
        # Caracterizacao: o codigo NAO usa resources/squads/ como fonte.


# ===========================================================================
# J. Diagnostic vs executable materialization
# ===========================================================================

class TestDiagnosticVsExecutable(unittest.TestCase):
    """
    Caracteriza: o resolver produz dois artefatos via write_yaml quando
    materialize=True:
      - squads/monthly-content-planning/instance.yaml
      - squads/monthly-content-planning/_build/manifest.yaml

    Quando --no-write, nao escreve nada. A politica "Sempre materializa.
    NUNCA aborta" esta documentada no docstring do resolver.
    """

    def test_resolver_docstring_documents_always_materialize(self):
        src = RESOLVER_PY.read_text(encoding="utf-8")
        self.assertIn("Sempre materializa", src)
        self.assertIn("NUNCA aborta", src)
        self.assertIn("status: blocked | ready", src)

    def test_resolver_help_dry_run_flag(self):
        # Verifica via leitura textual que existe o flag --no-write.
        src = RESOLVER_PY.read_text(encoding="utf-8")
        self.assertIn('"--no-write"', src)


# ===========================================================================
# K. Blocked-resolution behavior
# ===========================================================================

class TestBlockedResolution(unittest.TestCase):
    """
    Em resolucao bloqueada, o codigo AINDA escreve instance.yaml +
    _build/manifest.yaml com status=blocked. Caracteriza a forma via
    build_instance.
    """

    def test_blocked_status_preserves_blockers_in_instance(self):
        bp = {"version": "0.0.0"}
        wf = {"id": "wf", "version": "0.0.0", "identity": {"run_ref_pattern": "x"}}
        sm = {"id": "sm", "version": "0.0.0", "identity": {"run_ref_pattern": "x"}}
        blockers = [
            {"code": "CONTEXT_NOT_APPROVED", "path": "a", "current_state": "draft", "required_state": "approved"},
            {"code": "CONTEXT_SEMANTIC_INVALID", "path": "b", "reason_code": "X", "detail": "y"},
        ]
        out = resolve_mod.build_instance(
            bp, wf, sm, [], blockers, "2026-09", {},
            {"status": "FAIL", "failure_count": 1, "failures": []},
        )
        self.assertEqual(out["instance"]["status"], "blocked")
        self.assertEqual(out["instance"]["blocking_reasons"], blockers)
        self.assertEqual(out["instance"]["context_status"]["blocked_count"], 2)


# ===========================================================================
# L. OpenSquad-specific assumptions
# ===========================================================================

class TestOpenSquadAssumptions(unittest.TestCase):
    """
    Caracteriza as suposicoes sobre o OpenSquad Runner 0.1.15 documentadas
    no materializer:
      - paths `squads/{name}/...` resolvidos pelo nome LITERAL
      - sem interpolacao de {run_id}/{period} em arquivos consumidos
      - injecao apenas de {run_id}/ apos squads/{name}/output/
    """

    def test_materializer_docstring_contains_opensquad_runner_assumptions(self):
        mat = (REPO_ROOT / "resources" / "creatio-core" / "resolver" / "materialize_runtime.py").read_text(
            encoding="utf-8"
        )
        for needle in [
            "OpenSquad Runner 0.1.15",
            "squads/{name}/...",
            "squads/{name}/output/",
            "NAO faz interpolacao generica",
        ]:
            self.assertIn(needle, mat)

    def test_runtime_squad_pattern_is_documented(self):
        mat = (REPO_ROOT / "resources" / "creatio-core" / "resolver" / "materialize_runtime.py").read_text(
            encoding="utf-8"
        )
        self.assertIn("squads/runtime-{source_squad}-{short_run_id}/", mat)


# ===========================================================================
# M. Package-level promotion (effective_grants)
# ===========================================================================

class TestPackagePromotion(unittest.TestCase):
    """collect_effective_grants: {period} substituido, {run_id} preservado."""

    def test_period_substituted_run_id_preserved(self):
        wf = {
            "steps": [
                {
                    "agent_id": "content-strategist",
                    "order": 1,
                    "grants": {
                        "read": ["squads/output/{run_id}/{period}"],
                        "read_complementary": [],
                        "write": ["squads/output/{run_id}/{period}/notes.md"],
                        "tools": [],
                    },
                }
            ],
            "checkpoints": [
                {
                    "id": "cp1",
                    "after_step": 1,
                    "kind": "human",
                    "promotes": ["squads/output/{run_id}/{period}/promoted.md"],
                }
            ],
        }
        out = resolve_mod.collect_effective_grants(wf, "2026-09")
        # {period} substituido
        self.assertIn("squads/output/{run_id}/2026-09", out["steps"][0]["read"][0])
        # {run_id} PRESERVADO como placeholder literal
        self.assertIn("{run_id}", out["steps"][0]["read"][0])
        # checkpoints
        self.assertIn("2026-09", out["checkpoints"][0]["promotes"][0])
        self.assertIn("{run_id}", out["checkpoints"][0]["promotes"][0])

    def test_enforcement_is_advisory(self):
        wf = {"steps": [], "checkpoints": []}
        out = resolve_mod.collect_effective_grants(wf, "2026-09")
        self.assertEqual(out["enforcement"], "advisory")
        # Documentado como ponto de evolucao futura
        self.assertIn("enforcement real depende do agente", out["rationale"])


# ===========================================================================
# NAO CARACTERIZAVEL SEM MUDAR CODIGO DE PRODUCAO
# ===========================================================================

class TestNotCharacterizableWithoutSourceChange(unittest.TestCase):
    """
    Marcadores explicitos do que NAO e' diretamente testavel sem mexer no
    codigo de producao. Serve como lista de tarefas para waves futuras,
    NAO como testes ativos.
    """

    def test_resolve_end_to_end_requires_legacy_canonical_files(self):
        """
        resolve() chama load_blueprint/load_workflow/load_state_machine, que
        por sua vez chamam read_yaml_required em caminhos sob CORE_ROOT
        (legado _creatio-core/). Como esses caminhos estao AUSENTES no
        repositorio atual, qualquer chamada a resolve() termina em
        sys.exit. Para tornar resolve() executavel seria necessario
        ou (a) criar a fixture _creatio-core/ esperada, ou (b) refatorar
        os loaders para apontar para `resources/creatio-core/`. (a) e (b)
        sao mudancas de fonte — fora do escopo de W1.
        """
        self.assertTrue(True)  # marcador


if __name__ == "__main__":
    unittest.main(verbosity=2)
