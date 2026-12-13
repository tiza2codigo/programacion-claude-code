"""Alergias de la casa (HU-12): se guardan en SQLite y solo se aplican en
`filters.eligible_recipes()` (D6). CA-12.4 (nevera) llega con B4.
"""

import json
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient

from app.allergies import save_allergies
from app.catalog import all_ingredients
from app.config import REPO_ROOT
from app.domain import SLOTS
from app.filters import eligible_recipes
from app.main import create_app
from tests.conftest import DATA_DIR

RECIPES = json.loads((REPO_ROOT / "data" / "recipes.json").read_text("utf-8"))


def _with(ingredient_id: str) -> set[str]:
    """Ids de las recetas de `data/` que llevan ese ingrediente."""
    return {
        r["id"]
        for r in RECIPES
        if any(i["ingredient_id"] == ingredient_id for i in r["ingredients"])
    }


def _plan_ids(plan: dict) -> list[str]:
    return [day[slot]["recipe_id"] for day in plan["days"] for slot in SLOTS]


# --- CA-12.1: catálogo sin huevo -------------------------------------------------------------


def test_CA_12_1_egg_allergy_hides_the_25_recipes_with_egg(client: TestClient) -> None:
    assert len(client.get("/api/recipes").json()["recipes"]) == 120
    assert client.put("/api/allergies", json={"ingredient_ids": ["egg"]}).status_code == 200

    ids = {r["id"] for r in client.get("/api/recipes").json()["recipes"]}
    with_egg = _with("egg")
    assert len(with_egg) == 25 and "r090" in with_egg  # «Tortilla de patata»
    assert len(ids) == 95
    assert not ids & with_egg
    # También con filtros: la búsqueda no devuelve la tortilla.
    found = client.get("/api/recipes", params={"q": "tortilla"}).json()["recipes"]
    assert "r090" not in {r["id"] for r in found}


# --- CA-12.2: plan y cambio de comida sin huevo ----------------------------------------------


def test_CA_12_2_plan_and_meal_swap_have_no_egg(client: TestClient) -> None:
    with_egg = _with("egg")
    client.put("/api/allergies", json={"ingredient_ids": ["egg"]})

    for seed in range(20):
        plan = client.post("/api/plan", json={"seed": seed, "replace": True}).json()
        ids = _plan_ids(plan)
        assert len(set(ids)) == 14 and not set(ids) & with_egg, seed

    candidates = client.get("/api/plan/meals/monday/lunch/candidates").json()["recipes"]
    assert candidates and not {r["id"] for r in candidates} & with_egg
    for seed in range(20):
        plan = client.post("/api/plan/meals/monday/lunch/swap", json={"seed": seed}).json()
        assert plan["days"][0]["lunch"]["recipe_id"] not in with_egg, seed


def test_CA_12_2_swap_after_marking_the_allergy_proposes_no_egg(client: TestClient) -> None:
    # El plan de ejemplo ya tiene recetas con huevo; la alergia se marca después.
    with_egg = _with("egg")
    plan = client.post("/api/plan/example").json()
    assert set(_plan_ids(plan)) & with_egg
    client.put("/api/allergies", json={"ingredient_ids": ["egg"]})

    egg_recipe = sorted(with_egg - set(_plan_ids(plan)))[0]
    refused = client.post("/api/plan/meals/monday/dinner/swap", json={"recipe_id": egg_recipe})
    assert refused.status_code == 404
    for seed in range(20):
        plan = client.post("/api/plan/meals/monday/dinner/swap", json={"seed": seed}).json()
        assert plan["days"][0]["dinner"]["recipe_id"] not in with_egg, seed


# --- CA-12.3: una alergia pesa más que un básico ---------------------------------------------


def test_CA_12_3_allergy_to_a_basic_hides_its_recipes(conn: sqlite3.Connection) -> None:
    paprika = next(i for i in all_ingredients(conn) if i.id == "paprika")
    assert paprika.name == "pimentón" and paprika.is_basic
    with_paprika = _with("paprika")
    assert len(with_paprika) == 11 and "r034" in with_paprika  # «Guiso de pollo»

    save_allergies(conn, ["paprika"])

    ids = {r.id for r in eligible_recipes(conn)}
    assert len(ids) == 120 - 11
    assert not ids & with_paprika
    assert not {r.id for r in eligible_recipes(conn, for_plan=True)} & with_paprika


# --- CA-12.5: las alergias son de la casa y se guardan ---------------------------------------


def test_CA_12_5_allergies_persist_across_devices_and_restarts(db_path: Path) -> None:
    with TestClient(create_app(data_dir=DATA_DIR, db_path=db_path)) as device_a:
        assert device_a.get("/api/allergies").json() == {"ingredient_ids": []}
        saved = device_a.put("/api/allergies", json={"ingredient_ids": ["paprika", "egg", "egg"]})
        assert saved.json() == {"ingredient_ids": ["egg", "paprika"]}

    # Otro dispositivo, después de reiniciar el servidor (el catálogo se recarga desde `data/`).
    with TestClient(create_app(data_dir=DATA_DIR, db_path=db_path)) as device_b:
        assert device_b.get("/api/allergies").json() == {"ingredient_ids": ["egg", "paprika"]}
        assert len(device_b.get("/api/recipes").json()["recipes"]) == 120 - len(
            _with("egg") | _with("paprika")
        )
        # Gana el último cambio: la lista entera se sustituye.
        device_b.put("/api/allergies", json={"ingredient_ids": []})
        assert device_b.get("/api/allergies").json() == {"ingredient_ids": []}
        assert len(device_b.get("/api/recipes").json()["recipes"]) == 120


def test_CA_12_5_unknown_ingredient_is_rejected_and_nothing_changes(client: TestClient) -> None:
    client.put("/api/allergies", json={"ingredient_ids": ["egg"]})
    # `r090` es de `data/`, pero es una receta, no un ingrediente.
    response = client.put("/api/allergies", json={"ingredient_ids": ["shrimp", "r090"]})
    assert response.status_code == 404
    assert response.json() == {"detail": {"code": "ingredient_not_found"}}
    assert client.get("/api/allergies").json() == {"ingredient_ids": ["egg"]}
