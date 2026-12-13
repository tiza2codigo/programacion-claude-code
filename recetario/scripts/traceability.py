# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Lista los criterios `CA-xx.y` de la especificación que no aparecen en ningún test.

    uv run scripts/traceability.py            # solo informa y termina bien (fases 0 a 2)
    uv run scripts/traceability.py --strict   # falla si queda alguno (desde T9)

Un test cubre un criterio si lo lleva en su nombre:
- pytest: `def test_CA_06_2_lemon_rounds_up_to_1(...)`
- Vitest / Jest / Playwright: `it('CA-06.2: ...')`, `test(...)` o `describe(...)`
"""

import argparse
import re
import sys
from pathlib import Path

DEFAULT_ROOT = Path(__file__).resolve().parents[1]
SPEC = Path("docs") / "SPECIFICATION.md"

SKIP_DIRS = frozenset({".git", ".venv", "node_modules", "dist", "build", ".claude"})
TEST_FILE = re.compile(r"^(test_.*\.py|.*_test\.py|.*\.(test|spec)\.[cm]?[jt]sx?)$")

SPEC_ID = re.compile(r"\*\*(CA-\d{2}\.\d+)\*\*")
PY_TEST = re.compile(r"^\s*(?:async\s+)?def\s+(test_\w+)", re.MULTILINE)
PY_ID = re.compile(r"CA_(\d{2})_(\d+)")
JS_TEST = re.compile(r"\b(?:it|test|describe)(?:\.\w+)?\(\s*(['\"`])(.*?)\1")
JS_ID = re.compile(r"CA-\d{2}\.\d+")


def spec_ids(root: Path) -> list[str]:
    text = (root / SPEC).read_text("utf-8")
    return list(dict.fromkeys(SPEC_ID.findall(text)))


def test_files(root: Path) -> list[Path]:
    found: list[Path] = []
    for path in root.rglob("*"):
        rel = path.relative_to(root)
        if any(part in SKIP_DIRS for part in rel.parts):
            continue
        if path.is_file() and TEST_FILE.match(path.name):
            found.append(path)
    return sorted(found)


def ids_in_file(path: Path) -> set[str]:
    text = path.read_text("utf-8", errors="replace")
    if path.suffix == ".py":
        return {
            f"CA-{major}.{minor}"
            for name in PY_TEST.findall(text)
            for major, minor in PY_ID.findall(name)
        }
    return {ca for _, title in JS_TEST.findall(text) for ca in JS_ID.findall(title)}


def covered_ids(root: Path) -> dict[str, list[Path]]:
    covered: dict[str, list[Path]] = {}
    for path in test_files(root):
        for ca in ids_in_file(path):
            covered.setdefault(ca, []).append(path.relative_to(root))
    return covered


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Criterios de la especificación sin test.")
    parser.add_argument("--strict", action="store_true", help="falla si queda algún criterio")
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT, help="raíz del repositorio")
    args = parser.parse_args(argv)

    expected = spec_ids(args.root)
    covered = covered_ids(args.root)
    pending = [ca for ca in expected if ca not in covered]
    unknown = sorted(set(covered) - set(expected))

    print(f"Criterios con test: {len(expected) - len(pending)} de {len(expected)}")
    if pending:
        print("Sin test: " + ", ".join(pending))
    if unknown:
        print("Ids en tests que no están en la especificación: " + ", ".join(unknown))
    return 1 if args.strict and (pending or unknown) else 0


if __name__ == "__main__":
    sys.exit(main())
