"""Esquema SQLite (D4): catálogo derivado de `data/` y estado de la casa.

El catálogo se borra y se reconstruye en cada arranque; las tablas de la casa no se tocan.
"""

import sqlite3
from collections.abc import Iterator
from pathlib import Path

from fastapi import Request

from app.domain import DAYS, DIFFICULTIES, SLOTS, UNITS


def _in(values: tuple[str, ...]) -> str:
    return ", ".join(f"'{v}'" for v in values)


CATALOG_TABLES: tuple[str, ...] = (
    "recipe_steps",
    "recipe_ingredients",
    "recipe_tags",
    "recipes",
    "ingredients",
    "categories",
)

CATALOG_SCHEMA: tuple[str, ...] = (
    """CREATE TABLE categories (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        aisle_order INTEGER NOT NULL UNIQUE
    )""",
    f"""CREATE TABLE ingredients (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        category_id   TEXT NOT NULL REFERENCES categories(id),
        unit          TEXT NOT NULL CHECK (unit IN ({_in(UNITS)})),
        kcal_per_unit REAL NOT NULL,
        is_basic      INTEGER NOT NULL CHECK (is_basic IN (0, 1))
    )""",
    f"""CREATE TABLE recipes (
        id                   TEXT PRIMARY KEY,
        title                TEXT NOT NULL,
        servings             INTEGER NOT NULL CHECK (servings > 0),
        time_minutes         INTEGER NOT NULL CHECK (time_minutes > 0),
        difficulty           TEXT NOT NULL CHECK (difficulty IN ({_in(DIFFICULTIES)})),
        calories_per_serving INTEGER
    )""",
    """CREATE TABLE recipe_tags (
        recipe_id TEXT NOT NULL REFERENCES recipes(id),
        tag       TEXT NOT NULL,
        PRIMARY KEY (recipe_id, tag)
    )""",
    f"""CREATE TABLE recipe_ingredients (
        recipe_id     TEXT NOT NULL REFERENCES recipes(id),
        position      INTEGER NOT NULL,
        ingredient_id TEXT NOT NULL REFERENCES ingredients(id),
        quantity      REAL NOT NULL CHECK (quantity > 0),
        unit          TEXT NOT NULL CHECK (unit IN ({_in(UNITS)})),
        PRIMARY KEY (recipe_id, position)
    )""",
    """CREATE TABLE recipe_steps (
        recipe_id TEXT NOT NULL REFERENCES recipes(id),
        position  INTEGER NOT NULL,
        text      TEXT NOT NULL,
        PRIMARY KEY (recipe_id, position)
    )""",
)

# Estado de la casa (R6). Un único plan (D5): una fila con id = 1 y sus 14 huecos.
# `plan_meals.recipe_id` no lleva clave ajena porque el catálogo se reconstruye en cada arranque.
HOUSE_SCHEMA: tuple[str, ...] = (
    """CREATE TABLE IF NOT EXISTS plan (
        id          INTEGER PRIMARY KEY CHECK (id = 1),
        week_start  TEXT,
        servings    INTEGER NOT NULL CHECK (servings > 0),
        tags        TEXT NOT NULL DEFAULT '[]',
        max_minutes INTEGER,
        seed        INTEGER,
        updated_at  TEXT NOT NULL
    )""",
    f"""CREATE TABLE IF NOT EXISTS plan_meals (
        day       TEXT NOT NULL CHECK (day IN ({_in(DAYS)})),
        slot      TEXT NOT NULL CHECK (slot IN ({_in(SLOTS)})),
        recipe_id TEXT NOT NULL,
        PRIMARY KEY (day, slot)
    )""",
    # Alergias de la casa (HU-12). Sin clave ajena, por lo mismo que `plan_meals`.
    """CREATE TABLE IF NOT EXISTS allergies (
        ingredient_id TEXT PRIMARY KEY
    )""",
)


def connect(path: str | Path) -> sqlite3.Connection:
    """Abre la base en modo autocommit; las transacciones se abren con `BEGIN` explícito."""
    conn = sqlite3.connect(path, isolation_level=None, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def create_house_schema(conn: sqlite3.Connection) -> None:
    for statement in HOUSE_SCHEMA:
        conn.execute(statement)


def recreate_catalog_schema(conn: sqlite3.Connection) -> None:
    """Borra y crea las tablas del catálogo. Debe llamarse dentro de una transacción."""
    for table in CATALOG_TABLES:
        conn.execute(f"DROP TABLE IF EXISTS {table}")
    for statement in CATALOG_SCHEMA:
        conn.execute(statement)


def get_conn(request: Request) -> Iterator[sqlite3.Connection]:
    """Dependencia de FastAPI: una conexión por petición."""
    conn = connect(request.app.state.db_path)
    try:
        yield conn
    finally:
        conn.close()
