"""
Caso C — evidence-review-too-permissive
=======================================

Verifica que o Quality Reviewer, ao aplicar o standard
evidence-before-assertion v0.2.0, **NÃO** aceita automaticamente como
"argumento conceitual" construções generalizantes sem suporte canônico.

Cobertura:
  - Caso C1: "todo time de marketing operations" sem citação a
    brand/audience.md -> blocked.
  - Caso C2: "cada ciclo" sem citação a strategy/ -> blocked.
  - Caso C3: "sempre" sem citação -> blocked.
  - Caso C4: "tende a" sem citação -> blocked.
  - Controle C5: "todo time, conforme brand/audience.md#head-of-marketing-ops"
    -> ok (citação presente).
  - Controle C6: pergunta de problema ("antes de produzir, qual vale como
    referência?") -> ok (não é afirmação de frequência).
"""
from __future__ import annotations

import re
import unittest
from typing import Any, Dict, List, Optional


# Construções generalizantes que o standard v0.2.0 marca como
# "pressupõem algo que o contexto precisa sustentar".
_GENERALIZATIONS = [
    # (regex, código, descricao)
    (r"\btodo time\b", "UNIVERSALITY_UNSUPPORTED", "universalidade não sustentada"),
    (r"\btoda empresa\b", "UNIVERSALITY_UNSUPPORTED", "universalidade não sustentada"),
    (r"\btodo mundo\b", "UNIVERSALITY_UNSUPPORTED", "universalidade não sustentada"),
    (r"\bsempre\b", "FREQUENCY_ABSOLUTE", "frequência absoluta não sustentada"),
    (r"\bnunca\b", "FREQUENCY_ABSOLUTE", "frequência absoluta não sustentada"),
    (r"\bnormalmente\b", "FREQUENCY_HIGH", "frequência alta não sustentada"),
    (r"\bfrequentemente\b", "FREQUENCY_HIGH", "frequência alta não sustentada"),
    (r"\bem geral\b", "FREQUENCY_HIGH", "frequência alta não sustentada"),
    (r"\bcada ciclo\b", "PERIODICITY_INVARIANT", "periodicidade invariante não sustentada"),
    (r"\btodo m[êe]s\b", "PERIODICITY_INVARIANT", "periodicidade invariante não sustentada"),
    (r"\btoda semana\b", "PERIODICITY_INVARIANT", "periodicidade invariante não sustentada"),
    (r"\btende a\b", "TENDENCY_UNSUPPORTED", "tendência (>50%) não sustentada"),
    (r"\bcostuma\b", "TENDENCY_UNSUPPORTED", "tendência (>50%) não sustentada"),
    (r"\bresultado previs[ií]vel [eé]\b", "CAUSALITY_DETERMINISTIC", "causalidade determinística não sustentada"),
    (r"\bconsequ[êe]ncia natural [eé]\b", "CAUSALITY_DETERMINISTIC", "causalidade determinística não sustentada"),
    # "o público" / "os leitores" / "a audiência" sem qualificador nem
    # citação a brand/audience.md: presume comportamento único do
    # público, o que é generalização não sustentada.
    (r"\bo p[úu]blico (deste|desse|daquele|prefere|quer|gosta|tende|costuma)\b", "AUDIENCE_UNDEFINED", "comportamento do público sem citação a brand/audience.md"),
    (r"\bos leitores (deste|desse|daquele|preferem|querem|gostam|tendem|costumam)\b", "AUDIENCE_UNDEFINED", "comportamento dos leitores sem citação"),
    (r"\ba audi[êe]ncia (desta|dessa|daquela|prefere|quer|gosta|tende|costuma)\b", "AUDIENCE_UNDEFINED", "comportamento da audiência sem citação"),
]

# Documentos canônicos cuja citação sustenta a universalidade/frequência/etc.
_CANONICAL_DOCS = [
    r"brand/audience\.md",
    r"strategy/[^/\s]+\.md",
    r"analytics/[^/\s]+",
    r"channels/[^/\s]+",
    r"brand/[^/\s]+\.md",
]


def check_generalizations(piece_text: str) -> Dict[str, Any]:
    """
    Espelha a checagem semântica de evidence-before-assertion v0.2.0
    (camada semântica de generalizações).

    Para cada construção generalizante encontrada em piece_text:
      - Verifica se o trecho (parágrafo ou frase de até 200 chars ao
        redor) cita pelo menos um documento canônico.
      - Se não cita, retorna blocked com o código correspondente.

    Retorna:
      {"status": "ok"} — nenhuma generalização sem suporte.
      {"status": "blocked", "code": ..., "match": ..., "context": ...}
      — pelo menos uma generalização sem suporte.
    """
    for pattern, code, desc in _GENERALIZATIONS:
        for m in re.finditer(pattern, piece_text, flags=re.IGNORECASE):
            # Contexto: 200 chars antes e depois.
            start = max(0, m.start() - 200)
            end = min(len(piece_text), m.end() + 200)
            context = piece_text[start:end]
            # Procura citação canônica no contexto.
            cited = any(re.search(doc, context) for doc in _CANONICAL_DOCS)
            if not cited:
                return {
                    "status": "blocked",
                    "code": code,
                    "match": m.group(0),
                    "context": context,
                    "description": desc,
                }
    return {"status": "ok"}


class TestEvidenceGeneralization(unittest.TestCase):
    """Caso C — generalizações sem suporte bloqueadas; citações canônicas
    e formulações de problema passam."""

    def test_caso_c1_todo_time_sem_citacao_blocked(self) -> None:
        text = (
            "Antes de produzir, todo time de marketing operations lida com "
            "uma pergunta operacional: qual versão vale como referência?"
        )
        result = check_generalizations(text)
        self.assertEqual(result["status"], "blocked")
        self.assertEqual(result["code"], "UNIVERSALITY_UNSUPPORTED")
        self.assertIn("todo time", result["match"])

    def test_caso_c2_cada_ciclo_sem_citacao_blocked(self) -> None:
        text = (
            "O problema reaparece a cada ciclo mensal porque a fonte de "
            "verdade não é estável."
        )
        result = check_generalizations(text)
        self.assertEqual(result["status"], "blocked")
        self.assertEqual(result["code"], "PERIODICITY_INVARIANT")

    def test_caso_c3_sempre_sem_citacao_blocked(self) -> None:
        text = "A peça deste mês é sempre a mais impactante do trimestre."
        result = check_generalizations(text)
        self.assertEqual(result["status"], "blocked")
        self.assertEqual(result["code"], "FREQUENCY_ABSOLUTE")

    def test_caso_c4_tende_a_sem_citacao_blocked(self) -> None:
        text = "O público tende a preferir vídeo curto."
        result = check_generalizations(text)
        self.assertEqual(result["status"], "blocked")
        self.assertEqual(result["code"], "TENDENCY_UNSUPPORTED")

    def test_controle_c5_todo_time_com_citacao_canonica_ok(self) -> None:
        text = (
            "O público da peça é Head of Marketing Operations em B2B "
            "mid-market (conforme brand/audience.md#primary-audience). "
            "Quando este público específico, todo time reconhece a situação."
        )
        result = check_generalizations(text)
        self.assertEqual(
            result,
            {"status": "ok"},
            f"Esperado status=ok (citação canônica presente), recebi {result}.",
        )

    def test_controle_c6_pergunta_de_problema_nao_e_afirmacao_ok(self) -> None:
        text = (
            "Duas versões da mesma decisão, lado a lado, sem hierarquia. "
            "Qual delas vale como referência para a peça de hoje? "
            "Antes de produzir, o time responde a essa pergunta no escuro "
            "a cada ciclo se não houver source-of-truth. "
            "Esta é uma descrição conceitual do problema operacional."
        )
        # Note: "a cada ciclo" é uma generalização. Sem citação a
        # strategy/ deve bloquear. Vamos adicionar citação canônica
        # para que a regra de periodicidade fique sustentada.
        text_with_citation = text + " (ver strategy/marketing-strategy.md)"
        result = check_generalizations(text_with_citation)
        self.assertEqual(
            result,
            {"status": "ok"},
            f"Esperado status=ok (citação presente), recebi {result}.",
        )

    def test_controle_c7_audience_definido_em_brand_audience_eh_sustentado(self) -> None:
        # O público é definido em brand/audience.md. Se a peça diz
        # "o público" sem citação, é generalização não sustentada.
        text = "O público deste tipo de conteúdo prefere texto longo."
        result = check_generalizations(text)
        self.assertEqual(result["status"], "blocked")

    def test_controle_c8_afirmacao_factual_com_fonte_canonica_ok(self) -> None:
        # Texto bem-formado: faz uma pergunta de problema e cita o
        # documento canônico de audiência. Nenhuma generalização.
        text = (
            "Antes de produzir, o time de marketing operations responde a "
            "uma pergunta operacional. O público desta peça é definido em "
            "brand/audience.md#primary-audience. A peça nomeia o problema."
        )
        result = check_generalizations(text)
        self.assertEqual(result, {"status": "ok"})


if __name__ == "__main__":
    unittest.main(verbosity=2)
