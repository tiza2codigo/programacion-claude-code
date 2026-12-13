"""El plan de la casa en SQLite (B2, R6, D4, D5).

Un único plan: la fila `plan` con id = 1 y sus 14 huecos en `plan_meals`. Cada escritura sustituye
el plan entero en una transacción y pone un `updated_at` nuevo: gana el último cambio (D5).
"""

import json
import sqlite3
from collections.abc import Mapping
from datetime import UTC, date, datetime

from app import errors
from app.catalog import all_recipes
from app.domain import DAYS, SLOTS
from app.models import Plan, PlanDay, PlanMeal, PlanPrefs


def _now() -> datetime:
    return datetime.now(UTC)


def load_plan(conn: sqlite3.Connection) -> Plan:
    """El plan guardado. Lanza `errors.PlanNotFound` si la casa no tiene plan."""
    row = conn.execute(
        "SELECT week_start, servings, tags, max_minutes, seed, updated_at FROM plan WHERE id = 1"
    ).fetchone()
    if row is None:
        raise errors.PlanNotFound
    meals = {
        (m["day"], m["slot"]): m["recipe_id"]
        for m in conn.execute("SELECT day, slot, recipe_id FROM plan_meals")
    }
    # Búsqueda por id, no selección: el plan guardado se muestra entero aunque cambie el filtro.
    recipes = {r.id: r for r in all_recipes(conn)}

    def meal(day: str, slot: str) -> PlanMeal:
        recipe = recipes[meals[(day, slot)]]
        return PlanMeal(
            recipe_id=recipe.id,
            title=recipe.title,
            time_minutes=recipe.time_minutes,
            tags=list(recipe.tags),
        )

    return Plan(
        week_start=date.fromisoformat(row["week_start"]) if row["week_start"] else None,
        servings=row["servings"],
        prefs=PlanPrefs(tags=json.loads(row["tags"]), max_minutes=row["max_minutes"]),
        seed=row["seed"],
        updated_at=datetime.fromisoformat(row["updated_at"]),
        days=[PlanDay(day=d, lunch=meal(d, "lunch"), dinner=meal(d, "dinner")) for d in DAYS],
    )


def save_meals(
    conn: sqlite3.Connection,
    meals: Mapping[tuple[str, str], str],
    *,
    servings: int,
    prefs: PlanPrefs,
    seed: int | None = None,
    week_start: date | None = None,
    replace: bool = True,
) -> Plan:
    """Sustituye el plan de la casa por estos 14 huecos (`(día, hueco) → recipe_id`) y lo devuelve
    con su `updated_at` nuevo.

    Con `replace=False`, lanza `errors.PlanExists` si ya hay uno (CA-03.6).
    """
    rows = [(day, slot, meals[(day, slot)]) for day in DAYS for slot in SLOTS]
    conn.execute("BEGIN IMMEDIATE")
    try:
        if not replace and conn.execute("SELECT 1 FROM plan WHERE id = 1").fetchone():
            raise errors.PlanExists
        conn.execute("DELETE FROM plan_meals")
        conn.execute("DELETE FROM plan")
        conn.execute(
            "INSERT INTO plan (id, week_start, servings, tags, max_minutes, seed, updated_at)"
            " VALUES (1, ?, ?, ?, ?, ?, ?)",
            (
                week_start.isoformat() if week_start else None,
                servings,
                json.dumps(prefs.tags),
                prefs.max_minutes,
                seed,
                _now().isoformat(),
            ),
        )
        conn.executemany("INSERT INTO plan_meals (day, slot, recipe_id) VALUES (?, ?, ?)", rows)
        conn.execute("COMMIT")
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    return load_plan(conn)


def save_plan(conn: sqlite3.Connection, plan: Plan, *, replace: bool = True) -> Plan:
    """Guarda `plan` como plan de la casa (ver `save_meals`)."""
    return save_meals(
        conn,
        {(d.day, slot): getattr(d, slot).recipe_id for d in plan.days for slot in SLOTS},
        servings=plan.servings,
        prefs=plan.prefs,
        seed=plan.seed,
        week_start=plan.week_start,
        replace=replace,
    )


def set_servings(conn: sqlite3.Connection, servings: int) -> Plan:
    """Cambia las raciones del plan guardado (CA-06.7). Lanza `errors.PlanNotFound` si no hay."""
    conn.execute("BEGIN IMMEDIATE")
    try:
        updated = conn.execute(
            "UPDATE plan SET servings = ?, updated_at = ? WHERE id = 1",
            (servings, _now().isoformat()),
        ).rowcount
        if not updated:
            raise errors.PlanNotFound
        conn.execute("COMMIT")
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    return load_plan(conn)
