"""Lectura del catálogo desde SQLite. Los módulos de dominio no leen las tablas por su cuenta."""

import sqlite3
import unicodedata
from collections import defaultdict
from dataclasses import dataclass

from app.domain import Category, Ingredient, Recipe, RecipeIngredient
from app.errors import RecipeNotFound


def _recipes(conn: sqlite3.Connection, recipe_id: str | None = None) -> list[Recipe]:
    """Recetas del catálogo en el orden de sus ids; solo `recipe_id` si se indica."""
    where, params = ("WHERE recipe_id = ?", (recipe_id,)) if recipe_id else ("", ())

    tags: dict[str, list[str]] = defaultdict(list)
    for row in conn.execute(
        f"SELECT recipe_id, tag FROM recipe_tags {where} ORDER BY recipe_id, tag", params
    ):
        tags[row["recipe_id"]].append(row["tag"])

    ingredients: dict[str, list[RecipeIngredient]] = defaultdict(list)
    for row in conn.execute(
        "SELECT recipe_id, ingredient_id, quantity, unit FROM recipe_ingredients"
        f" {where} ORDER BY recipe_id, position",
        params,
    ):
        ingredients[row["recipe_id"]].append(
            RecipeIngredient(row["ingredient_id"], row["quantity"], row["unit"])
        )

    steps: dict[str, list[str]] = defaultdict(list)
    for row in conn.execute(
        f"SELECT recipe_id, text FROM recipe_steps {where} ORDER BY recipe_id, position", params
    ):
        steps[row["recipe_id"]].append(row["text"])

    where_recipe = "WHERE id = ?" if recipe_id else ""
    return [
        Recipe(
            id=row["id"],
            title=row["title"],
            servings=row["servings"],
            time_minutes=row["time_minutes"],
            difficulty=row["difficulty"],
            tags=tuple(tags[row["id"]]),
            ingredients=tuple(ingredients[row["id"]]),
            steps=tuple(steps[row["id"]]),
        )
        for row in conn.execute(
            "SELECT id, title, servings, time_minutes, difficulty FROM recipes"
            f" {where_recipe} ORDER BY id",
            params,
        )
    ]


def all_recipes(conn: sqlite3.Connection) -> list[Recipe]:
    """Todas las recetas del catálogo, en el orden de sus ids.

    Las consultas de recetas no la llaman directamente: pasan por `filters.eligible_recipes()` (D6).
    """
    return _recipes(conn)


def all_ingredients(conn: sqlite3.Connection) -> list[Ingredient]:
    return [
        Ingredient(r["id"], r["name"], r["category_id"], r["unit"], bool(r["is_basic"]))
        for r in conn.execute(
            "SELECT id, name, category_id, unit, is_basic FROM ingredients ORDER BY id"
        )
    ]


def all_categories(conn: sqlite3.Connection) -> list[Category]:
    return [
        Category(r["id"], r["name"], r["aisle_order"])
        for r in conn.execute("SELECT id, name, aisle_order FROM categories ORDER BY aisle_order")
    ]


# --- Búsqueda (CA-01.2) ----------------------------------------------------------------------


def normalize_text(text: str) -> str:
    """Texto sin tildes ni mayúsculas, para comparar («Champiñón» → «champinon»)."""
    decomposed = unicodedata.normalize("NFD", text.casefold())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def search_ingredients(conn: sqlite3.Connection, q: str | None = None) -> list[Ingredient]:
    """Ingredientes del catálogo cuyo nombre contiene `q`, sin distinguir mayúsculas ni tildes
    (CA-10.2). Primero los que empiezan por `q` y luego el resto, cada grupo por orden alfabético
    («cala» → calabacín, calabaza, bacalao). Sin `q`, todo el catálogo por orden alfabético.
    """
    needle = normalize_text(q or "").strip()
    found = [(normalize_text(i.name), i) for i in all_ingredients(conn)]
    found = [(name, i) for name, i in found if needle in name]
    found.sort(key=lambda pair: (not pair[0].startswith(needle), pair[0], pair[1].id))
    return [i for _, i in found]


# --- Receta para unas raciones (HU-02) -------------------------------------------------------


def scale_quantity(quantity: float, recipe_servings: int, servings: int) -> float:
    """Fórmula de escalado del glosario: `cantidad × raciones ÷ raciones de la receta`.

    Exacta, sin redondear (D8): el cliente la formatea (R3).
    """
    return quantity * servings / recipe_servings


@dataclass(frozen=True)
class ScaledIngredient:
    ingredient_id: str
    name: str
    category: str
    quantity: float
    unit: str
    is_basic: bool


@dataclass(frozen=True)
class ScaledRecipe:
    recipe: Recipe
    servings: int
    ingredients: tuple[ScaledIngredient, ...]


def scaled_recipe(
    conn: sqlite3.Connection, recipe_id: str, servings: int | None = None
) -> ScaledRecipe:
    """Receta con sus ingredientes del catálogo escalados a `servings` (CA-02.1–02.4).

    Sin `servings`, las raciones de la receta. Los ingredientes y los pasos van en el orden de
    `data/`. Lanza `RecipeNotFound` si la receta no existe.
    """
    found = _recipes(conn, recipe_id)
    if not found:
        raise RecipeNotFound(recipe_id)
    recipe = found[0]
    target = servings or recipe.servings
    catalog = {i.id: i for i in all_ingredients(conn)}
    return ScaledRecipe(
        recipe=recipe,
        servings=target,
        ingredients=tuple(
            ScaledIngredient(
                ingredient_id=item.ingredient_id,
                name=catalog[item.ingredient_id].name,
                category=catalog[item.ingredient_id].category,
                quantity=scale_quantity(item.quantity, recipe.servings, target),
                unit=item.unit,
                is_basic=catalog[item.ingredient_id].is_basic,
            )
            for item in recipe.ingredients
        ),
    )
