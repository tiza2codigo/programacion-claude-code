"""Lista de la compra (B3): HU-06 y HU-07, con el plan de ejemplo `data/meal_plan.json`."""

import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.catalog import all_ingredients
from app.db import connect
from app.domain import DAYS
from app.loader import read_meal_plan
from app.models import Plan, ShoppingList
from app.plan_store import load_plan
from app.shopping import build_shopping_list
from tests.conftest import DATA_DIR

UPDATED_AT = "2026-01-05T10:00:00+00:00"


def save_example_plan(conn: sqlite3.Connection, servings: int | None = None) -> None:
    """Guarda el plan de ejemplo en las tablas de la casa, como lo dejaría B2."""
    example = read_meal_plan(DATA_DIR)
    conn.execute("DELETE FROM plan_meals")
    conn.execute("DELETE FROM plan")
    conn.execute(
        "INSERT INTO plan (id, week_start, servings, updated_at) VALUES (1, ?, ?, ?)",
        (example.week_start.isoformat(), servings or example.servings, UPDATED_AT),
    )
    conn.executemany(
        "INSERT INTO plan_meals (day, slot, recipe_id) VALUES (?, ?, ?)",
        [(d.day, s, getattr(d, s)) for d in example.days for s in ("lunch", "dinner")],
    )


@pytest.fixture
def plan(conn: sqlite3.Connection) -> Plan:
    save_example_plan(conn)
    return load_plan(conn)


def items(shopping_list: ShoppingList) -> dict[str, tuple[float, str]]:
    return {i.ingredient_id: (i.quantity, i.unit) for g in shopping_list.groups for i in g.items}


# --- HU-06 -----------------------------------------------------------------------------------


def test_CA_06_1_each_ingredient_once_with_weekly_sum(conn: sqlite3.Connection, plan: Plan) -> None:
    result = build_shopping_list(conn, plan, [])
    ids = [i.ingredient_id for g in result.groups for i in g.items]
    assert len(ids) == len(set(ids))
    listed = items(result)
    assert listed["potato"] == (1350, "g")
    assert listed["vegetable_stock"] == (2800, "ml")
    assert listed["onion"] == (450, "g")


def test_CA_06_2_unit_ingredients_round_up_on_weekly_total(
    conn: sqlite3.Connection, plan: Plan
) -> None:
    listed = items(build_shopping_list(conn, plan, []))
    assert listed["lemon"] == (1, "unit")
    assert listed["apple"] == (2, "unit")
    assert listed["garlic"] == (3, "unit")
    assert listed["egg"] == (2, "unit")


def test_CA_06_3_other_units_are_not_rounded(conn: sqlite3.Connection, plan: Plan) -> None:
    listed = items(build_shopping_list(conn, plan, []))
    assert listed["carrot"][1] == "g"
    assert listed["carrot"][0] == pytest.approx(523.333, abs=1e-3)
    assert listed["ham"][0] == pytest.approx(73.333, abs=1e-3)
    assert listed["vinegar"] == (1, "tbsp")


def test_CA_06_4_no_basics(conn: sqlite3.Connection, plan: Plan) -> None:
    basics = {i.id for i in all_ingredients(conn) if i.is_basic}
    listed = items(build_shopping_list(conn, plan, []))
    assert {"salt", "olive_oil"} <= basics
    assert not basics & listed.keys()


def test_CA_06_5_grouped_by_aisle_and_sorted_by_name(conn: sqlite3.Connection, plan: Plan) -> None:
    result = build_shopping_list(conn, plan, [])
    assert [g.name for g in result.groups] == [
        "Frutas y verduras",
        "Carnicería",
        "Pescadería",
        "Lácteos y huevos",
        "Despensa",
    ]
    assert [g.category for g in result.groups] == ["produce", "meat", "fish", "dairy", "pantry"]
    assert [g.aisle_order for g in result.groups] == sorted(g.aisle_order for g in result.groups)
    for group in result.groups:
        assert group.items
        names = [i.name for i in group.items]
        assert names == sorted(names, key=lambda n: n.casefold()), group.category


def test_CA_06_6_list_is_recalculated_after_swapping_a_meal(
    conn: sqlite3.Connection, plan: Plan
) -> None:
    before = items(build_shopping_list(conn, plan, []))
    swapped = plan.model_copy(deep=True)
    monday = swapped.days[DAYS.index("monday")]
    monday.lunch = monday.lunch.model_copy(update={"recipe_id": "r034"})  # Guiso de pollo
    after = items(build_shopping_list(conn, swapped, []))
    assert after != before
    assert after["chicken"][0] == before.get("chicken", (0, "g"))[0] + 250  # 750 g / 6 x 2


def test_CA_06_7_servings_4_recalculates_and_rounds_again(
    conn: sqlite3.Connection, plan: Plan
) -> None:
    doubled = plan.model_copy(update={"servings": 4})
    listed = items(build_shopping_list(conn, doubled, []))
    assert listed["potato"] == (2700, "g")
    assert listed["carrot"][0] == pytest.approx(1046.667, abs=1e-3)
    assert listed["lemon"] == (1, "unit")  # 0,5 x 2 = 1
    assert listed["apple"] == (3, "unit")  # 1,5 x 2 = 3


# --- HU-07 -----------------------------------------------------------------------------------


def test_CA_07_1_fridge_items_are_removed_whatever_the_amount(
    conn: sqlite3.Connection, plan: Plan
) -> None:
    full = items(build_shopping_list(conn, plan, []))
    assert {"egg", "tomato"} <= full.keys()
    listed = items(build_shopping_list(conn, plan, ["egg", "tomato"]))
    assert "egg" not in listed
    assert "tomato" not in listed
    assert listed.keys() == full.keys() - {"egg", "tomato"}


def test_CA_07_2_without_fridge_every_non_basic_ingredient_appears(
    conn: sqlite3.Connection, plan: Plan
) -> None:
    result = build_shopping_list(conn, plan, [])
    assert result.removed_by_fridge == 0
    basics = {i.id for i in all_ingredients(conn) if i.is_basic}
    recipes = {r["ingredient_id"] for r in _plan_recipe_ingredients(conn)}
    assert items(result).keys() == recipes - basics


def _plan_recipe_ingredients(conn: sqlite3.Connection) -> list[sqlite3.Row]:
    return conn.execute(
        "SELECT DISTINCT ri.ingredient_id FROM recipe_ingredients ri"
        " JOIN plan_meals pm ON pm.recipe_id = ri.recipe_id"
    ).fetchall()


def test_CA_07_3_counts_ingredients_removed_by_fridge(conn: sqlite3.Connection, plan: Plan) -> None:
    # Cuentan los que estaban en la lista; no los básicos ni lo que el plan no usa.
    full = items(build_shopping_list(conn, plan, []))
    unused = next(i.id for i in all_ingredients(conn) if not i.is_basic and i.id not in full)
    fridge = ["egg", "tomato", "salt", unused]
    assert build_shopping_list(conn, plan, fridge).removed_by_fridge == 2


# --- Ruta ------------------------------------------------------------------------------------


def test_CA_06_1_route_returns_list_of_house_plan(client: TestClient, db_path: Path) -> None:
    house = connect(db_path)
    try:
        save_example_plan(house)
    finally:
        house.close()
    response = client.post("/api/shopping-list", json={})
    assert response.status_code == 200, response.text
    body = ShoppingList.model_validate(response.json())
    assert items(body)["potato"] == (1350, "g")
    assert body.removed_by_fridge == 0


def test_CA_07_1_route_uses_fridge_from_request_and_does_not_store_it(
    client: TestClient, db_path: Path
) -> None:
    house = connect(db_path)
    try:
        save_example_plan(house)
        tables_before = house.execute("SELECT name FROM sqlite_master").fetchall()
        response = client.post("/api/shopping-list", json={"fridge": ["egg", "tomato"]})
        assert response.status_code == 200, response.text
        body = ShoppingList.model_validate(response.json())
        assert not {"egg", "tomato"} & items(body).keys()
        assert body.removed_by_fridge == 2
        # R5: la nevera no deja rastro; la siguiente petición sin nevera vuelve a tenerlo todo.
        assert house.execute("SELECT name FROM sqlite_master").fetchall() == tables_before
        again = ShoppingList.model_validate(client.post("/api/shopping-list", json={}).json())
        assert {"egg", "tomato"} <= items(again).keys()
    finally:
        house.close()


def test_CA_06_1_route_without_house_plan_responds_404(client: TestClient) -> None:
    response = client.post("/api/shopping-list", json={"fridge": ["egg"]})
    assert response.status_code == 404
    assert response.json() == {"detail": {"code": "plan_not_found"}}
