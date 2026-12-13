"""Aplica las migraciones y carga tasks.json y users.json como datos de prueba.

Uso: uv run python -m api.seed [--new] [--sinteticas N]
Borra las tareas y usuarios existentes antes de cargar. Con --new borra
también el fichero de la base de datos y la crea desde cero. Con --sinteticas N
carga N tareas generadas en lugar de tasks.json (para pruebas de rendimiento).
"""

import json
import random
import sys
from datetime import date, timedelta
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import insert
from sqlmodel import Session, delete

from .auth import hash_password
from .db import API_DIR, DATABASE_URL, engine
from .models import AuthSession, Task, User

DATA_DIR = API_DIR.parent


def migrate() -> None:
    command.upgrade(Config(str(API_DIR / "alembic.ini")), "head")


def load(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))


def synthetic_tasks(n: int, usernames: list[str], rng_seed: int = 0) -> list[dict]:
    """N tareas repartidas al azar (pero siempre igual) entre columnas y usuarios."""
    rng = random.Random(rng_seed)
    verbs = ["Revisar", "Implementar", "Documentar", "Probar", "Mejorar", "Arreglar"]
    things = ["el login", "la búsqueda", "los informes", "la API", "el tablero", "las alertas"]
    labels = ["backend", "bug", "design", "docs", "frontend", "tests"]
    positions = {"todo": 0, "doing": 0, "done": 0}
    start = date(2026, 1, 1)
    rows = []
    for i in range(1, n + 1):
        column = rng.choices(list(positions), weights=[5, 2, 4])[0]
        positions[column] += 1
        created = start + timedelta(days=rng.randrange(300))
        rows.append(
            {
                "id": i,
                "title": f"{rng.choice(verbs)} {rng.choice(things)} #{i}",
                "column": column,
                "priority": rng.choice(["low", "medium", "high"]),
                "labels": rng.sample(labels, rng.randrange(3)),
                "assignee": rng.choice([*usernames, None]),
                "position": positions[column],
                "version": 1,
                "created_at": created,
                "completed_at": created + timedelta(days=rng.randrange(30)) if column == "done" else None,
                "due_date": created + timedelta(days=rng.randrange(60)) if rng.random() < 0.3 else None,
            }
        )
    return rows


def seed(synthetic: int | None = None) -> tuple[int, int]:
    """Carga los datos de prueba; con `synthetic`, esa cantidad de tareas generadas."""
    users = load(DATA_DIR / "users.json")
    with Session(engine) as session:
        session.exec(delete(Task))
        session.exec(delete(AuthSession))
        session.exec(delete(User))
        for u in users:
            session.add(
                User(
                    id=u["id"],
                    username=u["username"],
                    display_name=u["display_name"],
                    email=u.get("email"),
                    role=u.get("role", "member"),
                    password_hash=hash_password(u["password_demo"]),
                )
            )
        if synthetic is None:
            tasks = [Task.model_validate(t) for t in load(DATA_DIR / "tasks.json")]
            session.add_all(tasks)
        else:
            tasks = synthetic_tasks(synthetic, [u["username"] for u in users])
            session.execute(insert(Task), tasks)
        session.commit()
    return len(users), len(tasks)


def main() -> None:
    args = sys.argv[1:]
    synthetic = int(args[args.index("--sinteticas") + 1]) if "--sinteticas" in args else None
    if "--new" in args:
        # Empieza con un fichero de base de datos nuevo (solo SQLite).
        engine.dispose()
        if engine.url.database:
            Path(engine.url.database).unlink(missing_ok=True)
    migrate()
    n_users, n_tasks = seed(synthetic)
    print(f"{DATABASE_URL}: {n_users} usuarios y {n_tasks} tareas cargados")


if __name__ == "__main__":
    main()
