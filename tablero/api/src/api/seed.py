"""Aplica las migraciones y carga tasks.json y users.json como datos de prueba.

Uso: uv run python -m api.seed [--new]
Borra las tareas y usuarios existentes antes de cargar. Con --new borra
también el fichero de la base de datos y la crea desde cero.
"""

import json
import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlmodel import Session, delete

from .auth import hash_password
from .db import API_DIR, DATABASE_URL, engine
from .models import AuthSession, Task, User

DATA_DIR = API_DIR.parent


def migrate() -> None:
    command.upgrade(Config(str(API_DIR / "alembic.ini")), "head")


def load(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))


def seed() -> tuple[int, int]:
    users = load(DATA_DIR / "users.json")
    tasks = load(DATA_DIR / "tasks.json")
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
        for t in tasks:
            session.add(Task.model_validate(t))
        session.commit()
    return len(users), len(tasks)


def main() -> None:
    if "--new" in sys.argv[1:]:
        # Empieza con un fichero de base de datos nuevo (solo SQLite).
        engine.dispose()
        if engine.url.database:
            Path(engine.url.database).unlink(missing_ok=True)
    migrate()
    n_users, n_tasks = seed()
    print(f"{DATABASE_URL}: {n_users} usuarios y {n_tasks} tareas cargados")


if __name__ == "__main__":
    main()
