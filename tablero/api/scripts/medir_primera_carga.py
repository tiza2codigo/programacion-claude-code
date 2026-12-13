"""Compara la primera carga del tablero con todas las tareas o por páginas.

Uso: uv run python scripts/medir_primera_carga.py [N_TAREAS] [REPETICIONES]

Crea una base de datos de pruebas en un directorio temporal con N tareas
sintéticas (50.000 por defecto) y mide, dentro del proceso (sin red):
- antes: GET /tasks (lo que pedía la web: todas las tareas)
- ahora: GET /columns/{columna}/tasks?limit=50 para las tres columnas
"""

import os
import statistics
import sys
import tempfile
import time
from pathlib import Path

_tmpdir = tempfile.TemporaryDirectory(prefix="tablero-bench-")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_tmpdir.name) / 'bench.db'}"

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from api import seed  # noqa: E402
from api.db import engine  # noqa: E402
from api.main import app  # noqa: E402

COLUMNS = ("todo", "doing", "done")


def measure(fn, runs: int) -> tuple[float, int]:
    fn()  # calentamiento
    times, size = [], 0
    for _ in range(runs):
        start = time.perf_counter()
        size = fn()
        times.append((time.perf_counter() - start) * 1000)
    return statistics.median(times), size


def main() -> None:
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 50_000
    runs = int(sys.argv[2]) if len(sys.argv) > 2 else 10
    seed.migrate()
    seed.seed(synthetic=n)

    with TestClient(app) as client:
        r = client.post("/auth/login", json={"username": "leo", "password": "cambiame123"})
        r.raise_for_status()

        def full() -> int:
            r = client.get("/tasks")
            assert len(r.json()) == n
            return len(r.content)

        def paged() -> int:
            pages = [client.get(f"/columns/{c}/tasks", params={"limit": 50}) for c in COLUMNS]
            assert sum(p.json()["total"] for p in pages) == n
            return sum(len(p.content) for p in pages)

        before = measure(full, runs)
        after = measure(paged, runs)

    with engine.connect() as conn:
        plan = conn.execute(
            text(
                "EXPLAIN QUERY PLAN SELECT * FROM task WHERE \"column\" = 'todo' "
                "AND (position, id) > (100, 100) ORDER BY position, id LIMIT 50"
            )
        ).all()

    print(f"{n} tareas, mediana de {runs} repeticiones")
    print(f"  antes  GET /tasks               {before[0]:8.1f} ms  {before[1] / 1e6:6.2f} MB")
    print(f"  ahora  3 × /columns/…?limit=50  {after[0]:8.1f} ms  {after[1] / 1e3:6.1f} kB")
    print(f"  {before[0] / after[0]:.0f}× más rápido, {before[1] / after[1]:.0f}× menos datos")
    print("  plan de la página siguiente:", "; ".join(row[-1] for row in plan))
    _tmpdir.cleanup()


if __name__ == "__main__":
    main()
