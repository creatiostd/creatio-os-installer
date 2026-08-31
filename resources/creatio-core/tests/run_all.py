#!/usr/bin/env python3
"""
Runner dos testes de Core (correções pós-E2E 2).

Executa:
  - test_assets_completeness (Casos A, B1, B2, B3, B4)
  - test_evidence_generalization (Casos C1, C2, C3, C4, C5, C6, C7, C8)

Uso:
  python3 _creatio-core/tests/run_all.py
"""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

# Permite executar tanto como módulo quanto como script.
TESTS_DIR = Path(__file__).resolve().parent
if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))


def main() -> int:
    loader = unittest.TestLoader()
    suite = unittest.TestSuite()
    suite.addTests(loader.loadTestsFromName("test_assets_completeness"))
    suite.addTests(loader.loadTestsFromName("test_evidence_generalization"))

    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
