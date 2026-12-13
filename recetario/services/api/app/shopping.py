"""Lista de la compra del plan de la casa (B3).

La nevera llega en la petición y nunca se guarda (R5, D7).
"""

import math
import sqlite3
import unicodedata
from collections import defaultdict
from collections.abc import Collection
from fractions import Fraction

from app.catalog import all_categories, all_ingredients
from app.filters import eligible_recipes
from app.models import Plan, ShoppingGroup, ShoppingItem, ShoppingList


def _sort_key(name: str) -> tuple[str, str]:
    """Orden alfabético sin distinguir tildes ni mayúsculas («ñ» va tras «n»)."""
    folded = unicodedata.normalize("NFD", name.casefold())
    base = "".join(c for c in folded if not unicodedata.combining(c) or c == "̃")
    return base, name


def _exact(value: float) -> Fraction:
    """Valor decimal exacto de una cantidad de `data/`, sin el error de coma flotante."""
    return Fraction(repr(value))


def build_shopping_list(
    conn: sqlite3.Connection, plan: Plan, fridge: Collection[str]
) -> ShoppingList:
    """Suma las cantidades escaladas de la semana sin redondear y redondea arriba solo `unit`
    sobre el total (CA-06.1–06.3); sin básicos (CA-06.4); agrupada por `aisle_order` y en orden
    alfabético (CA-06.5); sin lo que hay en la nevera, contando lo quitado (CA-07.1–07.3)."""
    recipes = {r.id: r for r in eligible_recipes(conn)}
    ingredients = {i.id: i for i in all_ingredients(conn)}
    in_fridge = set(fridge)

    totals: dict[str, Fraction] = defaultdict(Fraction)
    for day in plan.days:
        for meal in (day.lunch, day.dinner):
            recipe = recipes.get(meal.recipe_id)
            if recipe is None:
                continue
            factor = Fraction(plan.servings, recipe.servings)
            for item in recipe.ingredients:
                totals[item.ingredient_id] += _exact(item.quantity) * factor

    items_by_category: dict[str, list[ShoppingItem]] = defaultdict(list)
    removed = 0
    for ingredient_id, total in totals.items():
        ingredient = ingredients[ingredient_id]
        if ingredient.is_basic:
            continue
        if ingredient_id in in_fridge:
            removed += 1
            continue
        quantity = math.ceil(total) if ingredient.unit == "unit" else total
        items_by_category[ingredient.category].append(
            ShoppingItem(
                ingredient_id=ingredient_id,
                name=ingredient.name,
                quantity=float(quantity),
                unit=ingredient.unit,
            )
        )

    groups = [
        ShoppingGroup(
            category=category.id,
            name=category.name,
            aisle_order=category.aisle_order,
            items=sorted(items_by_category[category.id], key=lambda i: _sort_key(i.name)),
        )
        for category in all_categories(conn)
        if items_by_category.get(category.id)
    ]
    return ShoppingList(groups=groups, removed_by_fridge=removed)
