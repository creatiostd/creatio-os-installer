"""
Caso A e B — asset-completeness-gap
===================================

Caso A: asset_ref + manifest entry + physical file  ->  Producer complete
       + QA pode PASS (filesystem validation ok).
Caso B: asset_ref + manifest entry + NO physical file  ->  Producer ou QA
       BLOCK -> peça NÃO fica proposed.

Estes testes NÃO dependem de grep em texto de instrução. Eles montam
working paths temporários com fixtures, instanciam as funções de
validação filesystem, e verificam o resultado contra as regras de
multichannel-adaptation v0.2.0 e quality-review v0.2.0.

Cobertura:
  - Caso A:
      1. Cria working path com assets/instagram-feed/01-foo.png
         (arquivo PNG real, 1x1 pixel).
      2. Cria assets.manifest.yaml com file_path apontando para ele.
      3. Cria piece frontmatter com assets[].asset_ref casando com
         a entry do manifest.
      4. Roda check_filesystem(piece, manifest, working_root).
      5. Espera return == "ok".

  - Caso B (sub-caso B1: Producer não materializou):
      1. Cria working path SEM o arquivo físico.
      2. Cria assets.manifest.yaml com file_path apontando para
         assets/instagram-feed/01-foo.png.
      3. Cria piece frontmatter com assets[].asset_ref casando.
      4. Roda check_filesystem. Espera return["code"] ==
         "ASSET_FILE_MISSING".

  - Caso B (sub-caso B2: arquivo vazio):
      1. Cria working path com assets/instagram-feed/01-foo.png VAZIO.
      2. Mesma sequência.
      3. Espera return["code"] == "ASSET_FILE_EMPTY".

  - Caso B (sub-caso B3: arquivo com tipo errado):
      1. Cria working path com assets/instagram-feed/01-foo.png
         contendo texto puro (não bytes de PNG).
      2. Espera return["code"] == "ASSET_FILE_TYPE_MISMATCH".

  - Caso B (sub-caso B4: manifest com file_exists — ad-hoc):
      1. Cria manifest com file_exists: pending (o estado que o E2E 2
         emitia).
      2. Espera que o validador IGNORE file_exists (campo removido) e
         cheque o filesystem normalmente.
"""
from __future__ import annotations

import os
import struct
import sys
import tempfile
import unittest
import zlib
from pathlib import Path
from typing import Any, Dict, List, Tuple

# ---------------------------------------------------------------------------
# Implementação da checagem (mesma lógica de quality-review v0.2.0 e
# multichannel-adaptation v0.2.0 — espelhada para ser testável sem
# precisar do agente de QA rodando).
# ---------------------------------------------------------------------------

# Magic numbers para tipos comuns. Mínimo para validar "é realmente PNG / JPEG".
_PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
_JPEG_MAGIC = b"\xff\xd8\xff"
_MEDIA_TYPE_MAGIC = {
    "image/png": _PNG_MAGIC,
    "image/jpeg": _JPEG_MAGIC,
}


def _make_minimal_png() -> bytes:
    """Gera um PNG 1x1 transparente mínimo (67 bytes)."""
    # Implementação manual para não depender de PIL.
    def chunk(tag: bytes, data: bytes) -> bytes:
        length = struct.pack(">I", len(data))
        crc = struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        return length + tag + data + crc
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 6, 0, 0, 0)
    idat = zlib.compress(b"\x00\x00\x00\x00\x00")
    iend = b""
    return sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", iend)


def check_filesystem(
    piece_frontmatter: Dict[str, Any],
    manifest_entries: List[Dict[str, Any]],
    working_root: Path,
) -> Dict[str, Any]:
    """
    Espelha a checagem obrigatória de quality-review v0.2.0 framework
    operacional item 2, e a regra de materialização de
    multichannel-adaptation v0.2.0.

    Retorna:
      {"status": "ok"} — todos os assets resolveram e existem.
      {"status": "blocked", "code": ..., "asset_ref": ..., "file_path": ...}
      — algum asset está ausente, vazio ou com tipo incorreto.
    """
    manifest_by_id = {e["logical_id"]: e for e in manifest_entries}
    for asset in piece_frontmatter.get("assets", []):
        asset_ref = asset.get("asset_ref")
        if not asset_ref:
            return {
                "status": "blocked",
                "code": "ASSET_REF_MISSING",
                "asset_ref": None,
                "file_path": None,
            }
        entry = manifest_by_id.get(asset_ref)
        if not entry:
            return {
                "status": "blocked",
                "code": "ASSET_MANIFEST_ENTRY_MISSING",
                "asset_ref": asset_ref,
                "file_path": None,
            }
        file_path = entry.get("file_path")
        if not file_path:
            return {
                "status": "blocked",
                "code": "ASSET_FILE_PATH_MISSING",
                "asset_ref": asset_ref,
                "file_path": None,
            }
        # `file_exists` foi removido do manifest em 2026-08-28 —
        # a única fonte de verdade é o filesystem.
        full_path = working_root / file_path
        if not full_path.exists():
            return {
                "status": "blocked",
                "code": "ASSET_FILE_MISSING",
                "asset_ref": asset_ref,
                "file_path": file_path,
            }
        if full_path.stat().st_size == 0:
            return {
                "status": "blocked",
                "code": "ASSET_FILE_EMPTY",
                "asset_ref": asset_ref,
                "file_path": file_path,
            }
        media_type = entry.get("media_type")
        # Apenas image/png e image/jpeg têm checagem de magic number
        # nesta versão. Outros media types passam com checagem de
        # não-vazio.
        if media_type == "image":
            head = full_path.read_bytes()[:8]
            if not (head.startswith(_PNG_MAGIC) or head.startswith(_JPEG_MAGIC)):
                return {
                    "status": "blocked",
                    "code": "ASSET_FILE_TYPE_MISMATCH",
                    "asset_ref": asset_ref,
                    "file_path": file_path,
                }
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Test fixtures
# ---------------------------------------------------------------------------

_PIECE_FRONT_A = {
    "id": "piece::period::2026-09::channel-instagram-feed::01::foo",
    "state": "draft",
    "assets": [
        {
            "asset_ref": "asset::period::2026-09::channel-instagram-feed::01::foo::01",
            "role": "primary_visual",
            "media_type": "image",
        }
    ],
}

_MANIFEST_ENTRY_A = {
    "logical_id": "asset::period::2026-09::channel-instagram-feed::01::foo::01",
    "role": "primary_visual",
    "media_type": "image",
    "file_path": "assets/instagram-feed/01-foo.png",
}


def _setup_working(workspace: Path, *, materialize: bool, file_kind: str = "png") -> Path:
    """
    Cria um working root com:
      - assets/instagram-feed/01-foo.png (se materialize=True)
      - assets.manifest.yaml

    Retorna o working_root.
    """
    working_root = workspace / "projects" / "monthly-planning" / "2026-09" / "_working" / "test-run"
    assets_dir = working_root / "assets" / "instagram-feed"
    assets_dir.mkdir(parents=True, exist_ok=True)

    file_path = working_root / "assets" / "instagram-feed" / "01-foo.png"
    if materialize:
        if file_kind == "png":
            file_path.write_bytes(_make_minimal_png())
        elif file_kind == "empty":
            file_path.write_bytes(b"")
        elif file_kind == "wrong-type":
            file_path.write_bytes(b"this is not a PNG file, just text")
        else:
            raise ValueError(f"unknown file_kind: {file_kind}")

    manifest = {
        "manifest": {
            "id": "test-manifest",
            "scope_type": "period",
            "scope_id": "2026-09",
            "status": "intact",
        },
        "entries": [_MANIFEST_ENTRY_A],
    }
    import yaml  # type: ignore
    (working_root / "assets.manifest.yaml").write_text(
        yaml.safe_dump(manifest, sort_keys=False, allow_unicode=True)
    )
    return working_root


# ---------------------------------------------------------------------------
# Test cases
# ---------------------------------------------------------------------------

class TestAssetCompleteness(unittest.TestCase):
    """Caso A: PASS / Caso B: BLOCK em 4 sub-casos."""

    def test_caso_a_asset_completo_QA_pode_PASS(self) -> None:
        """Caso A — asset_ref + manifest entry + physical file
        -> Producer complete -> QA pode PASS."""
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp)
            working_root = _setup_working(workspace, materialize=True, file_kind="png")
            result = check_filesystem(_PIECE_FRONT_A, [_MANIFEST_ENTRY_A], working_root)
            self.assertEqual(
                result,
                {"status": "ok"},
                f"Esperado status=ok, recebi {result}. "
                "Caso A: filesystem completo deveria permitir qa_verdict: pass.",
            )

    def test_caso_b1_producer_nao_materializou(self) -> None:
        """Caso B1 — asset_ref + manifest entry + NO physical file
        -> BLOCK com ASSET_FILE_MISSING. Peça NÃO fica proposed."""
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp)
            working_root = _setup_working(workspace, materialize=False)
            result = check_filesystem(_PIECE_FRONT_A, [_MANIFEST_ENTRY_A], working_root)
            self.assertEqual(result["status"], "blocked")
            self.assertEqual(result["code"], "ASSET_FILE_MISSING")
            self.assertEqual(result["file_path"], "assets/instagram-feed/01-foo.png")
            # IMPORTANTE: a peça NÃO deve transicionar para proposed.
            # A função check_filesystem devolve status=blocked, e é
            # responsabilidade do QA manter state: draft.
            self.assertNotEqual(result["status"], "ok")

    def test_caso_b2_arquivo_vazio(self) -> None:
        """Caso B2 — arquivo existe mas está vazio -> ASSET_FILE_EMPTY."""
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp)
            working_root = _setup_working(workspace, materialize=True, file_kind="empty")
            result = check_filesystem(_PIECE_FRONT_A, [_MANIFEST_ENTRY_A], working_root)
            self.assertEqual(result["status"], "blocked")
            self.assertEqual(result["code"], "ASSET_FILE_EMPTY")

    def test_caso_b3_arquivo_com_tipo_errado(self) -> None:
        """Caso B3 — arquivo existe mas não é PNG/JPEG -> ASSET_FILE_TYPE_MISMATCH."""
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp)
            working_root = _setup_working(workspace, materialize=True, file_kind="wrong-type")
            result = check_filesystem(_PIECE_FRONT_A, [_MANIFEST_ENTRY_A], working_root)
            self.assertEqual(result["status"], "blocked")
            self.assertEqual(result["code"], "ASSET_FILE_TYPE_MISMATCH")

    def test_caso_b4_manifest_com_file_exists_pending_e_ignorado(self) -> None:
        """Caso B4 — manifest com file_exists: pending (campo ad-hoc) deve
        ser IGNORADO: a única fonte de verdade é o filesystem. Sem
        arquivo físico, deve BLOQUEAR com ASSET_FILE_MISSING."""
        with tempfile.TemporaryDirectory() as tmp:
            workspace = Path(tmp)
            working_root = _setup_working(workspace, materialize=False)
            # Adiciona o campo ad-hoc file_exists: pending na entry.
            manifest_entry_with_adhoc = dict(_MANIFEST_ENTRY_A)
            manifest_entry_with_adhoc["file_exists"] = "pending"
            import yaml  # type: ignore
            manifest = {
                "manifest": {
                    "id": "test-manifest",
                    "scope_type": "period",
                    "scope_id": "2026-09",
                    "status": "intact",
                },
                "entries": [manifest_entry_with_adhoc],
            }
            (working_root / "assets.manifest.yaml").write_text(
                yaml.safe_dump(manifest, sort_keys=False, allow_unicode=True)
            )
            result = check_filesystem(_PIECE_FRONT_A, [manifest_entry_with_adhoc], working_root)
            self.assertEqual(result["status"], "blocked")
            self.assertEqual(
                result["code"],
                "ASSET_FILE_MISSING",
                "file_exists: pending NÃO é fonte de verdade; o filesystem é.",
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
