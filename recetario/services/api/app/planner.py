"""Generador del plan semanal y cambio de comidas sueltas (B2).

Reproducible (D9): usa siempre `random.Random(seed)`, nunca el aleatorio global. Las recetas salen
de `filters.eligible_recipes()`, que es donde se aplican las alergias (D6): aquí no se filtran.
"""

import random
import sqlite3
from datetime import UTC, datetime

from app import errors
from app.domain import DAYS, PLAN_SIZE, SLOTS, Day, Recipe, Slot
from app.filters import eligible_recipes
from app.models import Plan, PlanDay, PlanMeal, PlanPrefs, RecipeSummary


def _plan_recipes(conn: sqlite3.Connection, prefs: PlanPrefs) -> list[Recipe]:
    """Recetas aptas para el plan que cumplen `prefs`, en el orden de sus ids (D6)."""
    return eligible_recipes(conn, tags=prefs.tags, max_minutes=prefs.max_minutes, for_plan=True)


def _meal(recipe: Recipe) -> PlanMeal:
    return PlanMeal(
        recipe_id=recipe.id,
        title=recipe.title,
        time_minutes=recipe.time_minutes,
        tags=list(recipe.tags),
    )


def _summary(recipe: Recipe) -> RecipeSummary:
    return RecipeSummary(
        id=recipe.id,
        title=recipe.title,
        servings=recipe.servings,
        time_minutes=recipe.time_minutes,
        difficulty=recipe.difficulty,
        tags=list(recipe.tags),
    )


def generate_plan(conn: sqlite3.Connection, prefs: PlanPrefs, servings: int, seed: int) -> Plan:
    """14 recetas distintas que cumplen `prefs` (CA-03.1–03.4, CA-03.7).

    Lanza `errors.NotEnoughRecipes` si cumplen menos de 14 (CA-03.5).
    """
    recipes = _plan_recipes(conn, prefs)
    if len(recipes) < PLAN_SIZE:
        raise errors.NotEnoughRecipes(len(recipes))
    chosen = iter(random.Random(seed).sample(recipes, PLAN_SIZE))
    return Plan(
        servings=servings,
        prefs=prefs,
        seed=seed,
        updated_at=datetime.now(UTC),
        days=[
            PlanDay(day=day, lunch=_meal(next(chosen)), dinner=_meal(next(chosen))) for day in DAYS
        ],
    )


def _candidates(conn: sqlite3.Connection, plan: Plan) -> list[Recipe]:
    used = {getattr(d, slot).recipe_id for d in plan.days for slot in SLOTS}
    return [r for r in _plan_recipes(conn, plan.prefs) if r.id not in used]


def swap_candidates(
    conn: sqlite3.Connection, plan: Plan, day: Day, slot: Slot
) -> list[RecipeSummary]:
    """Recetas válidas para un hueco: cumplen las preferencias y no están en ningún hueco del plan,
    tampoco en el que se cambia (CA-04.3). Iguales para todos los huecos: el plan no distingue
    comida de cena."""
    return [_summary(r) for r in _candidates(conn, plan)]


def swap_meal(
    conn: sqlite3.Connection,
    plan: Plan,
    day: Day,
    slot: Slot,
    recipe_id: str | None = None,
    seed: int | None = None,
) -> Plan:
    """Cambia solo ese hueco (CA-04.1, CA-04.2). Con `recipe_id`, por esa receta; sin ella, por una
    propuesta automática. Lanza `errors.NoCandidates` si no queda ninguna (CA-04.4) y
    `errors.RecipeNotFound` si `recipe_id` no es una de las válidas para el hueco."""
    candidates = _candidates(conn, plan)
    if not candidates:
        raise errors.NoCandidates
    if recipe_id is None:
        new = random.Random(seed).choice(candidates)
    else:
        new = next((r for r in candidates if r.id == recipe_id), None)
        if new is None:
            raise errors.RecipeNotFound(recipe_id)
    days = [d.model_copy(update={slot: _meal(new)}) if d.day == day else d for d in plan.days]
    return plan.model_copy(update={"days": days, "updated_at": datetime.now(UTC)})
