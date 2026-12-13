"""`scripts/traceability.py` encuentra los ids de los criterios en los tests (arquitectura §6).

Los ids del repositorio de ejemplo (`CA-90.x`) no existen en la especificación real, para que este
test no cuente como cobertura de ningún criterio. Se escriben partidos por la misma razón.
"""

import importlib.util
from pathlib import Path
from types import ModuleType

import pytest

from app.config import REPO_ROOT


def _load_script() -> ModuleType:
    spec = importlib.util.spec_from_file_location(
        "traceability", REPO_ROOT / "scripts" / "traceability.py"
    )
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


traceability = _load_script()
CA = "CA"  # se concatena para que el escáner no lea los ejemplos de este fichero


@pytest.fixture
def example_repo(tmp_path: Path) -> Path:
    (tmp_path / "docs").mkdir()
    (tmp_path / "docs" / "SPECIFICATION.md").write_text(
        f"- **{CA}-90.1** Uno.\n- **{CA}-90.2** Dos.\n- **{CA}-90.3** Tres.\n", "utf-8"
    )
    py_tests = tmp_path / "services" / "api" / "tests"
    py_tests.mkdir(parents=True)
    (py_tests / "test_example.py").write_text(
        f"def test_{CA}_90_1_something():\n    pass\n\ndef helper_{CA}_90_3():\n    pass\n",
        "utf-8",
    )
    ts_tests = tmp_path / "apps" / "web" / "src"
    ts_tests.mkdir(parents=True)
    (ts_tests / "Example.test.tsx").write_text(
        f"it('{CA}-90.2: shows something', () => {{}});\n", "utf-8"
    )
    ignored = tmp_path / "node_modules" / "pkg"
    ignored.mkdir(parents=True)
    (ignored / "x.test.ts").write_text(f"it('{CA}-90.3: ignored', () => {{}});\n", "utf-8")
    return tmp_path


def test_T0_traceability_finds_ids_in_example_tests(example_repo: Path) -> None:
    covered = traceability.covered_ids(example_repo)
    assert set(covered) == {f"{CA}-90.1", f"{CA}-90.2"}


def test_T0_traceability_reports_without_failing(
    example_repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert traceability.main(["--root", str(example_repo)]) == 0
    out = capsys.readouterr().out
    assert "2 de 3" in out
    assert f"{CA}-90.3" in out


def test_T0_traceability_strict_fails_with_pending_criteria(example_repo: Path) -> None:
    assert traceability.main(["--root", str(example_repo), "--strict"]) == 1


def test_T0_traceability_reads_the_real_specification() -> None:
    ids = traceability.spec_ids(REPO_ROOT)
    assert f"{CA}-01.1" in ids
    assert f"{CA}-13.5" in ids
    assert traceability.main([]) == 0
