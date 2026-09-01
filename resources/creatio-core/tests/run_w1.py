#!/usr/bin/env python3
"""
W1 — Caracterizacao do Resolver.

Este runner NAO substitui run_all.py: ele coexiste como superficie
explicita de teste da W1, sem modificar o runner canonico dos testes
de Core. A W2+ decidira se este runner converge com run_all.py.

Uso:
  PYTHONDONTWRITEBYTECODE=1 python3 resources/creatio-core/tests/run_w1.py
"""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

TESTS_DIR = Path(__file__).resolve().parent
if str(TESTS_DIR) not in sys.path:
    sys.path.insert(0, str(TESTS_DIR))


def main() -> int:
    loader = unittest.TestLoader()
    suite = unittest.TestSuite()
    suite.addTests(loader.loadTestsFromName("test_resolver_characterization"))
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
