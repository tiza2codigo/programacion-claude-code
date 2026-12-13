"""Tipos y códigos del dominio, compartidos por todos los módulos de la API.

La API no devuelve textos de interfaz: devuelve estos códigos y el cliente los traduce (D8).
"""

from dataclasses import dataclass
from typing import Literal, get_args

Tag = Literal[
    "vegetarian",
    "vegan",
    "gluten-free",
    "lactose-free",
    "quick",
    "high-protein",
    "breakfast",
    "dessert",
]
# Etiquetas que se pueden pedir como preferencia del plan (HU-03).
PlanTag = Literal["vegetarian", "vegan", "gluten-free", "lactose-free", "quick", "high-protein"]
# Una receta con alguna de estas etiquetas no es apta para el plan (glosario).
NON_PLAN_TAGS: frozenset[str] = frozenset({"breakfast", "dessert"})

Unit = Literal["g", "ml", "tbsp", "tsp", "unit"]
Difficulty = Literal["easy", "medium", "hard"]
CategoryId = Literal["produce", "meat", "fish", "dairy", "bakery", "pantry", "spices"]
Day = Literal["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
Slot = Literal["lunch", "dinner"]

TAGS: tuple[str, ...] = get_args(Tag)
UNITS: tuple[str, ...] = get_args(Unit)
DIFFICULTIES: tuple[str, ...] = get_args(Difficulty)
CATEGORY_IDS: tuple[str, ...] = get_args(CategoryId)
DAYS: tuple[str, ...] = get_args(Day)
SLOTS: tuple[str, ...] = get_args(Slot)

PLAN_SIZE = len(DAYS) * len(SLOTS)  # 14 comidas

# Básicos (glosario): sal, aceite de oliva y todo lo de la categoría `spices`.
BASIC_INGREDIENT_IDS: frozenset[str] = frozenset({"salt", "olive_oil"})
BASIC_CATEGORY_IDS: frozenset[str] = frozenset({"spices"})


def is_basic(ingredient_id: str, category_id: str) -> bool:
    return ingredient_id in BASIC_INGREDIENT_IDS or category_id in BASIC_CATEGORY_IDS


@dataclass(frozen=True)
class Category:
    id: str
    name: str
    aisle_order: int


@dataclass(frozen=True)
class Ingredient:
    id: str
    name: str
    category: str
    unit: str
    is_basic: bool


@dataclass(frozen=True)
class RecipeIngredient:
    ingredient_id: str
    quantity: float
    unit: str


@dataclass(frozen=True)
class Recipe:
    id: str
    title: str
    servings: int
    time_minutes: int
    difficulty: str
    tags: tuple[str, ...]
    ingredients: tuple[RecipeIngredient, ...]
    steps: tuple[str, ...]
