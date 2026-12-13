"""B2 · Plan de la casa: generador, cambio de comidas, raciones y guardado (HU-03, HU-04, HU-05).

Las alergias en el plan (CA-12.2) llegan con su tarea.
"""

import sqlite3
from collections.abc import Callable
from datetime import datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app import errors, planner
from app.catalog import all_recipes
from app.domain import DAYS, SLOTS
from app.models import PlanPrefs

# Cumplen exactamente 14 recetas aptas: tras generar el plan no queda ninguna sin usar.
EXACTLY_14 = {"tags": ["high-protein"], "max_minutes": 40}

Json = dict[str, Any]


def meals(plan: Json) -> dict[tuple[str, str], str]:
    return {(d["day"], s): d[s]["recipe_id"] for d in plan["days"] for s in SLOTS}


@pytest.fixture
def recipes(conn: sqlite3.Connection) -> dict[str, Any]:
    return {r.id: r for r in all_recipes(conn)}


@pytest.fixture
def create(client: TestClient) -> Callable[..., Json]:
    def _create(**body: Any) -> Json:
        response = client.post("/api/plan", json={"seed": 7, **body})
        assert response.status_code == 200, response.text
        return response.json()

    return _create


# --- HU-03 · Generar el plan -----------------------------------------------------------------


def test_CA_03_1_plan_has_seven_days_with_lunch_and_dinner(create: Callable[..., Json]) -> None:
    plan = create()
    assert [d["day"] for d in plan["days"]] == list(DAYS)
    assert all(d["lunch"]["recipe_id"] and d["dinner"]["recipe_id"] for d in plan["days"])
    assert len(meals(plan)) == 14


@pytest.mark.parametrize("seed", range(20))
def test_CA_03_2_plan_recipes_are_all_different(conn: sqlite3.Connection, seed: int) -> None:
    plan = planner.generate_plan(conn, PlanPrefs(), servings=2, seed=seed)
    ids = [getattr(d, s).recipe_id for d in plan.days for s in SLOTS]
    assert len(set(ids)) == 14


def test_CA_03_3_plan_respects_tags_and_max_minutes(
    create: Callable[..., Json], recipes: dict[str, Any]
) -> None:
    plan = create(prefs={"tags": ["vegetarian"], "max_minutes": 45})
    for recipe_id in meals(plan).values():
        assert "vegetarian" in recipes[recipe_id].tags
        assert recipes[recipe_id].time_minutes <= 45
    assert plan["prefs"] == {"tags": ["vegetarian"], "max_minutes": 45}


@pytest.mark.parametrize("seed", range(20))
def test_CA_03_4_plan_has_no_breakfast_nor_dessert(
    conn: sqlite3.Connection, recipes: dict[str, Any], seed: int
) -> None:
    plan = planner.generate_plan(conn, PlanPrefs(), servings=2, seed=seed)
    for d in plan.days:
        for s in SLOTS:
            assert not {"breakfast", "dessert"} & set(recipes[getattr(d, s).recipe_id].tags)


def test_CA_03_5_not_enough_recipes_reports_available_and_needed(client: TestClient) -> None:
    response = client.post(
        "/api/plan", json={"prefs": {"tags": ["vegan", "gluten-free"], "max_minutes": 30}}
    )
    assert response.status_code == 422
    assert response.json() == {
        "detail": {"code": "not_enough_recipes", "available": 6, "needed": 14}
    }
    assert client.get("/api/plan").status_code == 404  # no se crea ningún plan


def test_CA_03_6_new_plan_without_replace_is_rejected_and_old_one_kept(
    client: TestClient, create: Callable[..., Json]
) -> None:
    first = create()
    response = client.post("/api/plan", json={"seed": 8})
    assert response.status_code == 409
    assert response.json() == {"detail": {"code": "plan_exists"}}
    assert meals(client.get("/api/plan").json()) == meals(first)


def test_CA_03_6_new_plan_with_replace_substitutes_it(
    client: TestClient, create: Callable[..., Json]
) -> None:
    create()
    second = create(seed=8, replace=True, prefs={"tags": ["vegan"]})
    assert client.get("/api/plan").json() == second
    assert second["seed"] == 8


def test_CA_03_7_same_seed_and_prefs_give_same_plan(conn: sqlite3.Connection) -> None:
    prefs = PlanPrefs(tags=["vegetarian"], max_minutes=45)
    first = planner.generate_plan(conn, prefs, servings=2, seed=42)
    second = planner.generate_plan(conn, prefs, servings=2, seed=42)
    assert first.days == second.days
    other = planner.generate_plan(conn, prefs, servings=2, seed=43)
    assert other.days != first.days


def test_CA_03_7_seed_is_saved_with_the_plan_and_reproduces_it(
    client: TestClient, create: Callable[..., Json]
) -> None:
    plan = client.post("/api/plan", json={}).json()  # sin semilla: la elige el servidor
    assert isinstance(plan["seed"], int)
    again = create(seed=plan["seed"], replace=True)
    assert meals(again) == meals(plan)


# --- HU-04 · Cambiar una comida suelta -------------------------------------------------------


def test_CA_04_1_swap_changes_only_that_meal(
    client: TestClient, create: Callable[..., Json]
) -> None:
    before = meals(create())
    response = client.post("/api/plan/meals/wednesday/dinner/swap", json={"seed": 1})
    assert response.status_code == 200, response.text
    after = meals(response.json())
    assert meals(client.get("/api/plan").json()) == after  # el cambio se guarda
    old, new = before.pop(("wednesday", "dinner")), after.pop(("wednesday", "dinner"))
    assert new != old
    assert after == before


@pytest.mark.parametrize("seed", range(10))
def test_CA_04_2_swapped_recipe_meets_prefs_and_is_not_repeated(
    client: TestClient, create: Callable[..., Json], recipes: dict[str, Any], seed: int
) -> None:
    create(prefs={"tags": ["vegetarian"], "max_minutes": 45})
    plan = client.post("/api/plan/meals/monday/lunch/swap", json={"seed": seed}).json()
    new = recipes[plan["days"][0]["lunch"]["recipe_id"]]
    assert "vegetarian" in new.tags and new.time_minutes <= 45
    assert not {"breakfast", "dessert"} & set(new.tags)
    assert len(set(meals(plan).values())) == 14


def test_CA_04_3_candidates_are_the_valid_unused_recipes(
    client: TestClient, create: Callable[..., Json], recipes: dict[str, Any]
) -> None:
    plan = create(prefs={"tags": ["vegetarian"], "max_minutes": 45})
    response = client.get("/api/plan/meals/wednesday/dinner/candidates")
    assert response.status_code == 200
    body = response.json()
    assert (body["day"], body["slot"]) == ("wednesday", "dinner")
    ids = [r["id"] for r in body["recipes"]]
    assert len(ids) == 49 - 14  # 49 vegetarianas aptas de ≤ 45 min, menos las del plan
    assert not set(ids) & set(meals(plan).values())
    assert all("vegetarian" in recipes[i].tags and recipes[i].time_minutes <= 45 for i in ids)


def test_CA_04_3_swap_with_a_chosen_recipe_from_the_list(
    client: TestClient, create: Callable[..., Json]
) -> None:
    create()
    chosen = client.get("/api/plan/meals/friday/lunch/candidates").json()["recipes"][3]
    plan = client.post("/api/plan/meals/friday/lunch/swap", json={"recipe_id": chosen["id"]})
    assert plan.status_code == 200
    friday = plan.json()["days"][4]
    assert friday["lunch"] == {
        "recipe_id": chosen["id"],
        "title": chosen["title"],
        "time_minutes": chosen["time_minutes"],
        "tags": chosen["tags"],
    }


def test_CA_04_3_swap_rejects_a_recipe_that_is_not_valid_for_the_slot(
    client: TestClient, create: Callable[..., Json]
) -> None:
    plan = create()
    used = meals(plan)[("monday", "dinner")]
    for recipe_id in (used, "r999"):
        response = client.post("/api/plan/meals/friday/lunch/swap", json={"recipe_id": recipe_id})
        assert response.status_code == 404
        assert response.json() == {"detail": {"code": "recipe_not_found"}}
    assert meals(client.get("/api/plan").json()) == meals(plan)


def test_CA_04_4_no_candidates_left_keeps_the_plan(
    client: TestClient, create: Callable[..., Json]
) -> None:
    plan = create(prefs=EXACTLY_14)
    assert client.get("/api/plan/meals/wednesday/dinner/candidates").json()["recipes"] == []
    response = client.post("/api/plan/meals/wednesday/dinner/swap", json={})
    assert response.status_code == 409
    assert response.json() == {"detail": {"code": "no_candidates"}}
    assert client.get("/api/plan").json() == plan


def test_CA_04_4_planner_raises_no_candidates(conn: sqlite3.Connection) -> None:
    plan = planner.generate_plan(conn, PlanPrefs.model_validate(EXACTLY_14), servings=2, seed=3)
    with pytest.raises(errors.NoCandidates):
        planner.swap_meal(conn, plan, "wednesday", "dinner")


# --- HU-05 · Conservar y compartir el plan ---------------------------------------------------


def test_CA_05_1_plan_is_the_same_for_every_device(
    client: TestClient, create: Callable[..., Json]
) -> None:
    plan = create(servings=3, prefs={"tags": ["vegetarian"], "max_minutes": 45})
    # Otro dispositivo: otra petición, otra conexión a la misma base.
    other = client.get("/api/plan")
    assert other.status_code == 200
    assert other.json() == plan
    assert other.json()["servings"] == 3


def test_CA_05_1_plan_survives_a_restart(db_path: Any, create: Callable[..., Json]) -> None:
    from app.main import create_app
    from tests.conftest import DATA_DIR

    plan = create()
    with TestClient(create_app(data_dir=DATA_DIR, db_path=db_path)) as restarted:
        assert restarted.get("/api/plan").json() == plan


def test_CA_05_1_no_plan_returns_404(client: TestClient) -> None:
    response = client.get("/api/plan")
    assert response.status_code == 404
    assert response.json() == {"detail": {"code": "plan_not_found"}}
    for method, url, body in (
        ("PATCH", "/api/plan", {"servings": 4}),
        ("GET", "/api/plan/meals/monday/lunch/candidates", None),
        ("POST", "/api/plan/meals/monday/lunch/swap", {}),
    ):
        assert client.request(method, url, json=body).status_code == 404


def test_CA_05_2_example_plan_is_loaded(client: TestClient) -> None:
    response = client.post("/api/plan/example")
    assert response.status_code == 200
    plan = response.json()
    monday = plan["days"][0]
    assert monday["day"] == "monday"
    assert monday["lunch"]["title"] == "Arroz con espinaca"
    assert monday["dinner"]["title"] == "Crema de champiñón"
    assert plan["servings"] == 2
    assert plan["week_start"] == "2026-01-05"
    assert client.get("/api/plan").json() == plan


def test_CA_05_4_changes_from_another_device_are_seen_last_one_wins(
    client: TestClient, create: Callable[..., Json]
) -> None:
    first = create()
    # Dos dispositivos cambian el plan: el último cambio es el que queda (R6, D5).
    client.post("/api/plan/meals/monday/lunch/swap", json={"seed": 1})
    last = client.patch("/api/plan", json={"servings": 5}).json()
    seen = client.get("/api/plan").json()
    assert seen == last
    assert seen["servings"] == 5
    assert meals(seen)[("monday", "lunch")] != meals(first)[("monday", "lunch")]
    assert datetime.fromisoformat(seen["updated_at"]) > datetime.fromisoformat(first["updated_at"])


# --- CA-06.7 · Raciones del plan -------------------------------------------------------------


def test_CA_06_7_change_plan_servings_keeps_the_meals(client: TestClient) -> None:
    client.post("/api/plan/example")
    before = client.get("/api/plan").json()
    response = client.patch("/api/plan", json={"servings": 4})
    assert response.status_code == 200
    after = response.json()
    assert after["servings"] == 4
    assert meals(after) == meals(before)
    assert client.get("/api/plan").json()["servings"] == 4
