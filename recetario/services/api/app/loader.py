"""Carga del catálogo desde `data/*.json` (R1, D4).

Los ficheros solo se leen: se validan contra su esquema actual y se copian a SQLite.
"""

import json
import sqlite3
from datetime import date
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.db import create_house_schema, recreate_catalog_schema
from app.domain import CategoryId, Day, Difficulty, Tag, Unit, is_basic

RECIPES_FILE = "recipes.json"
INGREDIENTS_FILE = "ingredients.json"
MEAL_PLAN_FILE = "meal_plan.json"


class _DataModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class DataCategory(_DataModel):
    id: CategoryId
    name: str = Field(min_length=1)
    aisle_order: int


class DataIngredient(_DataModel):
    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    category: CategoryId
    unit: Unit
    kcal_per_unit: float


class DataIngredientsFile(_DataModel):
    categories: list[DataCategory]
    ingredients: list[DataIngredient]


class DataRecipeIngredient(_DataModel):
    ingredient_id: str
    quantity: float = Field(gt=0)
    unit: Unit


class DataRecipe(_DataModel):
    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    servings: int = Field(gt=0)
    time_minutes: int = Field(gt=0)
    difficulty: Difficulty
    tags: list[Tag]
    ingredients: list[DataRecipeIngredient]
    steps: list[str]
    calories_per_serving: int | None = None


class DataPlanDay(_DataModel):
    day: Day
    lunch: str
    dinner: str


class DataMealPlan(_DataModel):
    week_start: date
    servings: int = Field(gt=0)
    days: list[DataPlanDay]


def _read_json(path: Path) -> Any:
    with path.open("rb") as file:  # solo lectura (R1)
        return json.load(file)


def read_ingredients(data_dir: Path) -> DataIngredientsFile:
    return DataIngredientsFile.model_validate(_read_json(data_dir / INGREDIENTS_FILE))


def read_recipes(data_dir: Path) -> list[DataRecipe]:
    return [DataRecipe.model_validate(r) for r in _read_json(data_dir / RECIPES_FILE)]


def read_meal_plan(data_dir: Path) -> DataMealPlan:
    return DataMealPlan.model_validate(_read_json(data_dir / MEAL_PLAN_FILE))


def load_catalog(conn: sqlite3.Connection, data_dir: Path) -> None:
    """Reconstruye el catálogo en una sola transacción. No toca las tablas de la casa."""
    catalog = read_ingredients(data_dir)
    recipes = read_recipes(data_dir)

    conn.execute("BEGIN")
    try:
        recreate_catalog_schema(conn)
        conn.executemany(
            "INSERT INTO categories (id, name, aisle_order) VALUES (?, ?, ?)",
            [(c.id, c.name, c.aisle_order) for c in catalog.categories],
        )
        conn.executemany(
            "INSERT INTO ingredients (id, name, category_id, unit, kcal_per_unit, is_basic)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            [
                (i.id, i.name, i.category, i.unit, i.kcal_per_unit, is_basic(i.id, i.category))
                for i in catalog.ingredients
            ],
        )
        for r in recipes:
            conn.execute(
                "INSERT INTO recipes (id, title, servings, time_minutes, difficulty,"
                " calories_per_serving) VALUES (?, ?, ?, ?, ?, ?)",
                (r.id, r.title, r.servings, r.time_minutes, r.difficulty, r.calories_per_serving),
            )
            conn.executemany(
                "INSERT INTO recipe_tags (recipe_id, tag) VALUES (?, ?)",
                [(r.id, tag) for tag in r.tags],
            )
            conn.executemany(
                "INSERT INTO recipe_ingredients (recipe_id, position, ingredient_id, quantity,"
                " unit) VALUES (?, ?, ?, ?, ?)",
                [
                    (r.id, pos, i.ingredient_id, i.quantity, i.unit)
                    for pos, i in enumerate(r.ingredients)
                ],
            )
            conn.executemany(
                "INSERT INTO recipe_steps (recipe_id, position, text) VALUES (?, ?, ?)",
                [(r.id, pos, text) for pos, text in enumerate(r.steps)],
            )
        violations = conn.execute("PRAGMA foreign_key_check").fetchall()
        if violations:
            raise ValueError(f"data/ tiene referencias rotas: {[tuple(v) for v in violations]}")
        conn.execute("COMMIT")
    except BaseException:
        conn.execute("ROLLBACK")
        raise


def init_db(conn: sqlite3.Connection, data_dir: Path) -> None:
    """Prepara la base al arrancar: crea las tablas de la casa si faltan y recarga el catálogo."""
    create_house_schema(conn)
    load_catalog(conn, data_dir)
