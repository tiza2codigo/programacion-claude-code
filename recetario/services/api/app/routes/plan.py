"""`/api/plan`: el plan de la casa (B2)."""

import secrets
import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends

from app import config, plan_store, planner
from app.db import get_conn
from app.domain import Day, Slot
from app.loader import read_meal_plan
from app.models import Candidates, Plan, PlanCreate, PlanPrefs, PlanUpdate, SwapRequest
from app.routes.common import (
    NO_CANDIDATES,
    NOT_ENOUGH_RECIPES,
    NOT_IMPLEMENTED,
    PLAN_EXISTS,
    PLAN_NOT_FOUND,
)

router = APIRouter(prefix="/api/plan", tags=["plan"], responses=NOT_IMPLEMENTED)

Conn = Annotated[sqlite3.Connection, Depends(get_conn)]

# Semillas que caben en la columna INTEGER de SQLite.
_MAX_SEED = 2**31


@router.get("", operation_id="getPlan", responses=PLAN_NOT_FOUND)
def get_plan(conn: Conn) -> Plan:
    """Plan de la casa, con `updated_at` (CA-05.1, CA-05.4)."""
    return plan_store.load_plan(conn)


@router.post("", operation_id="createPlan", responses={**PLAN_EXISTS, **NOT_ENOUGH_RECIPES})
def create_plan(conn: Conn, body: PlanCreate) -> Plan:
    """Genera y guarda el plan (CA-03, CA-12.2)."""
    seed = body.seed if body.seed is not None else secrets.randbelow(_MAX_SEED)
    plan = planner.generate_plan(conn, body.prefs, body.servings, seed)
    return plan_store.save_plan(conn, plan, replace=body.replace)


@router.patch("", operation_id="updatePlan", responses=PLAN_NOT_FOUND)
def update_plan(conn: Conn, body: PlanUpdate) -> Plan:
    """Cambia las raciones del plan (CA-06.7)."""
    return plan_store.set_servings(conn, body.servings)


@router.post("/example", operation_id="loadExamplePlan")
def load_example_plan(conn: Conn) -> Plan:
    """Carga `data/meal_plan.json` como plan de la casa (CA-05.2)."""
    example = read_meal_plan(config.data_dir())
    meals = {(d.day, "lunch"): d.lunch for d in example.days}
    meals |= {(d.day, "dinner"): d.dinner for d in example.days}
    return plan_store.save_meals(
        conn,
        meals,
        servings=example.servings,
        prefs=PlanPrefs(),
        week_start=example.week_start,
    )


@router.get(
    "/meals/{day}/{slot}/candidates", operation_id="getSwapCandidates", responses=PLAN_NOT_FOUND
)
def get_swap_candidates(conn: Conn, day: Day, slot: Slot) -> Candidates:
    """Recetas válidas para un hueco (CA-04.3)."""
    plan = plan_store.load_plan(conn)
    return Candidates(day=day, slot=slot, recipes=planner.swap_candidates(conn, plan, day, slot))


@router.post(
    "/meals/{day}/{slot}/swap",
    operation_id="swapMeal",
    responses={**PLAN_NOT_FOUND, **NO_CANDIDATES},
)
def swap_meal(conn: Conn, day: Day, slot: Slot, body: SwapRequest) -> Plan:
    """Cambia una comida suelta (CA-04, CA-12.2)."""
    plan = plan_store.load_plan(conn)
    swapped = planner.swap_meal(conn, plan, day, slot, recipe_id=body.recipe_id, seed=body.seed)
    return plan_store.save_plan(conn, swapped)
