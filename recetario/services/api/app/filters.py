"""Único punto por el que pasan todas las consultas de recetas (D6).

Firma fijada en T0 para que B2, B3 y B4 trabajen contra ella. Aplica los filtros (búsqueda,
etiquetas, tiempo y aptas para el plan) y siempre las alergias guardadas de la casa (HU-12): ni el
catálogo, ni el plan, ni el cambio de comida, ni la nevera filtran alergias por su cuenta.
"""

import sqlite3
from collections.abc import Collection

from app.allergies import load_allergies
from app.catalog import all_recipes, normalize_text
from app.domain import NON_PLAN_TAGS, Recipe


def eligible_recipes(
    conn: sqlite3.Connection,
    *,
    q: str | None = None,
    tags: Collection[str] = (),
    max_minutes: int | None = None,
    for_plan: bool = False,
) -> list[Recipe]:
    """Recetas que cumplen los filtros y no llevan alérgenos, en el orden de sus ids.

    - Alergias: fuera toda receta con algún ingrediente marcado, aunque sea un básico (CA-12.1,
      CA-12.3). Se leen de la casa; no se pasan como argumento.
    - `q`: el título contiene el texto, sin distinguir mayúsculas ni tildes (CA-01.2).
    - `tags`: la receta tiene todas las etiquetas (CA-01.3).
    - `max_minutes`: `time_minutes` ≤ `max_minutes` (CA-01.4).
    - `for_plan`: solo recetas aptas para el plan, sin `breakfast` ni `dessert` (CA-03.4).
    """
    allergens = set(load_allergies(conn))
    needle = normalize_text(q.strip()) if q else ""
    required = set(tags)
    return [
        r
        for r in all_recipes(conn)
        if not any(i.ingredient_id in allergens for i in r.ingredients)
        and (not needle or needle in normalize_text(r.title))
        and required <= set(r.tags)
        and (max_minutes is None or r.time_minutes <= max_minutes)
        and not (for_plan and NON_PLAN_TAGS & set(r.tags))
    ]
