"""Recetas con lo que hay en la nevera (B4).

Las recetas salen de `filters.eligible_recipes()`, con los mismos filtros que el catálogo (CA-11.5)
y, por tanto, sin las que llevan alérgenos de la casa (CA-12.4). La nevera llega en la petición y
no se guarda (R5).
"""

import sqlite3
from collections.abc import Collection

from app.catalog import all_ingredients
from app.domain import Recipe
from app.filters import eligible_recipes
from app.models import Match, Matches, MissingIngredient, RecipeSummary

# «Te falta poco»: recetas a las que les faltan 1 o 2 ingredientes no básicos (CA-11.3).
MAX_MISSING = 2


def _summary(recipe: Recipe) -> RecipeSummary:
    return RecipeSummary(
        id=recipe.id,
        title=recipe.title,
        servings=recipe.servings,
        time_minutes=recipe.time_minutes,
        difficulty=recipe.difficulty,
        tags=list(recipe.tags),
    )


def find_matches(
    conn: sqlite3.Connection,
    fridge: Collection[str],
    tags: Collection[str] = (),
    max_minutes: int | None = None,
) -> Matches:
    """`possible`: no falta ningún ingrediente no básico (CA-11.1, CA-11.2). `almost`: faltan 1 o 2
    (CA-11.3). Cada apartado, por ausentes y luego por tiempo, de menos a más (CA-11.4).

    Los ids de la nevera que no son del catálogo no cuentan para nada, como en la compra.
    """
    present = set(fridge)
    catalog = {i.id: i for i in all_ingredients(conn)}
    possible: list[tuple[tuple[int, int, str], Match]] = []
    almost: list[tuple[tuple[int, int, str], Match]] = []

    for recipe in eligible_recipes(conn, tags=tags, max_minutes=max_minutes):
        missing_ids = list(
            dict.fromkeys(
                item.ingredient_id
                for item in recipe.ingredients
                if not catalog[item.ingredient_id].is_basic and item.ingredient_id not in present
            )
        )
        if len(missing_ids) > MAX_MISSING:
            continue
        match = Match(
            recipe=_summary(recipe),
            missing=[MissingIngredient(ingredient_id=i, name=catalog[i].name) for i in missing_ids],
        )
        # A igualdad de ausentes y de tiempo, el id deja el orden fijo.
        key = (len(missing_ids), recipe.time_minutes, recipe.id)
        (almost if missing_ids else possible).append((key, match))

    return Matches(
        possible=[m for _, m in sorted(possible, key=lambda p: p[0])],
        almost=[m for _, m in sorted(almost, key=lambda p: p[0])],
    )
