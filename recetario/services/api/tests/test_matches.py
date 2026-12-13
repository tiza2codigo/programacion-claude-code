"""Recetas con lo que hay (B4): CA-11.1–11.6 y CA-12.4."""

import json
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.allergies import save_allergies
from app.config import REPO_ROOT
from app.domain import is_basic
from app.matcher import find_matches
from app.models import Matches

RECIPES = {r["id"]: r for r in json.loads((REPO_ROOT / "data" / "recipes.json").read_text())}
CATEGORY = {
    i["id"]: i["category"]
    for i in json.loads((REPO_ROOT / "data" / "ingredients.json").read_text())["ingredients"]
}
SALAD_FRIDGE = ["lettuce", "tomato", "orange", "vinegar"]


def _non_basic(recipe_id: str) -> set[str]:
    return {
        i["ingredient_id"]
        for i in RECIPES[recipe_id]["ingredients"]
        if not is_basic(i["ingredient_id"], CATEGORY[i["ingredient_id"]])
    }


def _ids(matches: Matches) -> tuple[list[str], list[str]]:
    return [m.recipe.id for m in matches.possible], [m.recipe.id for m in matches.almost]


# --- CA-11.1 y CA-11.2: recetas posibles -----------------------------------------------------


def test_CA_11_1_possible_means_every_non_basic_ingredient_is_present(
    conn: sqlite3.Connection,
) -> None:
    fridge = ["egg", "potato", "onion", "milk", "rice", "tomato", "bread"]
    matches = find_matches(conn, fridge)
    assert matches.possible
    for match in matches.possible:
        assert _non_basic(match.recipe.id) <= set(fridge)
        assert match.missing == []
    # Y no se queda fuera ninguna receta posible.
    expected = {rid for rid in RECIPES if _non_basic(rid) <= set(fridge)}
    assert {m.recipe.id for m in matches.possible} == expected


def test_CA_11_2_orange_salad_is_possible_without_salt_nor_oil(conn: sqlite3.Connection) -> None:
    ingredients = {i["ingredient_id"] for i in RECIPES["r004"]["ingredients"]}
    assert {"salt", "olive_oil"} <= ingredients
    possible, _ = _ids(find_matches(conn, SALAD_FRIDGE))
    assert possible == ["r004"]  # «Ensalada de naranja»


def test_CA_11_1_unknown_fridge_ids_count_for_nothing(conn: sqlite3.Connection) -> None:
    assert find_matches(conn, [*SALAD_FRIDGE, "r004", "Ensalada"]) == find_matches(
        conn, SALAD_FRIDGE
    )


# --- CA-11.3 y CA-11.4: «Te falta poco» y orden ----------------------------------------------


def test_CA_11_3_almost_lists_recipes_missing_1_or_2_with_what_is_missing(
    conn: sqlite3.Connection,
) -> None:
    matches = find_matches(conn, SALAD_FRIDGE)
    by_id = {m.recipe.id: m for m in matches.almost}
    assert [(i.ingredient_id, i.name) for i in by_id["r005"].missing] == [
        ("tuna", "atún en conserva")
    ]
    assert {i.ingredient_id for i in by_id["r090"].missing} == {"egg", "potato"}
    for match in matches.almost:
        missing = {i.ingredient_id for i in match.missing}
        assert 1 <= len(missing) <= 2
        assert missing == _non_basic(match.recipe.id) - set(SALAD_FRIDGE)
    # Las que tienen 3 o más ausentes no salen en ningún apartado.
    expected = {rid for rid in RECIPES if 1 <= len(_non_basic(rid) - set(SALAD_FRIDGE)) <= 2}
    assert set(by_id) == expected


def test_CA_11_3_basics_are_never_listed_as_missing(conn: sqlite3.Connection) -> None:
    matches = find_matches(conn, [])
    for match in matches.almost:
        assert all(not is_basic(i.ingredient_id, CATEGORY[i.ingredient_id]) for i in match.missing)


def test_CA_11_4_each_section_sorted_by_missing_then_time(conn: sqlite3.Connection) -> None:
    matches = find_matches(conn, ["egg", "bread", "tomato", "lettuce", "cheese"])
    assert len(matches.possible) > 1 and len(matches.almost) > 1
    for section in (matches.possible, matches.almost):
        keys = [(len(m.missing), m.recipe.time_minutes) for m in section]
        assert keys == sorted(keys)
    assert {len(m.missing) for m in matches.almost} == {1, 2}


def test_CA_11_4_order_is_stable(conn: sqlite3.Connection) -> None:
    assert find_matches(conn, SALAD_FRIDGE) == find_matches(conn, list(reversed(SALAD_FRIDGE)))


# --- CA-11.5: filtros ------------------------------------------------------------------------


def test_CA_11_5_tags_and_max_minutes_are_respected(conn: sqlite3.Connection) -> None:
    unfiltered = find_matches(conn, SALAD_FRIDGE)
    matches = find_matches(conn, SALAD_FRIDGE, tags=["vegan", "gluten-free"], max_minutes=20)
    all_results = [*matches.possible, *matches.almost]
    assert all_results
    for match in all_results:
        assert {"vegan", "gluten-free"} <= set(match.recipe.tags)
        assert match.recipe.time_minutes <= 20
    expected = [
        m.recipe.id
        for m in unfiltered.almost
        if {"vegan", "gluten-free"} <= set(m.recipe.tags) and m.recipe.time_minutes <= 20
    ]
    assert [m.recipe.id for m in matches.almost] == expected
    # «Ensalada de naranja» tarda 22 min: con 20 de máximo deja de ser posible.
    assert matches.possible == []


# --- CA-11.6: nada sale con lo que hay -------------------------------------------------------


def test_CA_11_6_no_possible_nor_almost_recipe_gives_empty_sections(
    conn: sqlite3.Connection,
) -> None:
    # Sin filtros, con almendra y miel salen recetas en «Te falta poco»; sin gluten y en 15 min, no.
    assert find_matches(conn, ["almond", "honey"]).almost
    matches = find_matches(conn, ["almond", "honey"], tags=["gluten-free"], max_minutes=15)
    assert matches == Matches(possible=[], almost=[])


# --- CA-12.4: las alergias también valen para la nevera --------------------------------------


def test_CA_12_4_shrimp_allergy_hides_rice_with_shrimp(conn: sqlite3.Connection) -> None:
    fridge = ["shrimp", "rice"]
    _, almost = _ids(find_matches(conn, fridge))
    assert "r024" in almost  # «Arroz con gamba», sin alergia, está en «Te falta poco»
    full = ["shrimp", "rice", "onion", "vegetable_stock"]
    assert "r024" in _ids(find_matches(conn, full))[0]

    save_allergies(conn, ["shrimp"])
    for current in (fridge, full):
        possible, almost = _ids(find_matches(conn, current))
        assert "r024" not in possible and "r024" not in almost
        assert not any("shrimp" in _non_basic(rid) for rid in possible + almost)


# --- Ruta ------------------------------------------------------------------------------------


def test_CA_11_2_route_returns_possible_and_almost(client: TestClient) -> None:
    response = client.post("/api/matches", json={"fridge": SALAD_FRIDGE})
    assert response.status_code == 200, response.text
    body = response.json()
    [salad] = body["possible"]
    assert salad["missing"] == []
    assert salad["recipe"] == {
        "id": "r004",
        "title": "Ensalada de naranja",
        "servings": RECIPES["r004"]["servings"],
        "time_minutes": 22,
        "difficulty": RECIPES["r004"]["difficulty"],
        "tags": sorted(RECIPES["r004"]["tags"]),
    }
    first = body["almost"][0]
    assert first["missing"] and set(first["missing"][0]) == {"ingredient_id", "name"}


def test_CA_12_4_route_applies_the_house_allergies(client: TestClient) -> None:
    client.put("/api/allergies", json={"ingredient_ids": ["shrimp"]})
    response = client.post("/api/matches", json={"fridge": ["shrimp", "rice"]})
    ids = [m["recipe"]["id"] for m in response.json()["possible"] + response.json()["almost"]]
    assert "r024" not in ids


@pytest.mark.parametrize(
    "body", [{"fridge": "egg"}, {"tags": ["spicy"]}, {"max_minutes": 0}, {"pantry": []}]
)
def test_CA_11_5_route_validates_the_body(client: TestClient, body: dict) -> None:
    assert client.post("/api/matches", json=body).status_code == 422
