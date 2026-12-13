"""Alergias de la casa en SQLite (HU-12, R6, D4).

Son ids de ingredientes del catálogo. Cada escritura sustituye la lista entera: gana el último
cambio (decisión 9 de la especificación). Solo se aplican en `filters.eligible_recipes()` (D6).
"""

import sqlite3
from collections.abc import Iterable

from app import errors


def load_allergies(conn: sqlite3.Connection) -> list[str]:
    """Ids de los ingredientes marcados como alergia, ordenados."""
    return [
        row["ingredient_id"]
        for row in conn.execute("SELECT ingredient_id FROM allergies ORDER BY ingredient_id")
    ]


def save_allergies(conn: sqlite3.Connection, ingredient_ids: Iterable[str]) -> list[str]:
    """Sustituye las alergias de la casa por estas, sin repetidos, y las devuelve.

    Lanza `errors.IngredientNotFound` si algún id no es del catálogo; entonces no cambia nada.
    """
    wanted = sorted(set(ingredient_ids))
    conn.execute("BEGIN IMMEDIATE")
    try:
        known = {row["id"] for row in conn.execute("SELECT id FROM ingredients")}
        unknown = [i for i in wanted if i not in known]
        if unknown:
            raise errors.IngredientNotFound(unknown[0])
        conn.execute("DELETE FROM allergies")
        conn.executemany("INSERT INTO allergies (ingredient_id) VALUES (?)", [(i,) for i in wanted])
        conn.execute("COMMIT")
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    return load_allergies(conn)
