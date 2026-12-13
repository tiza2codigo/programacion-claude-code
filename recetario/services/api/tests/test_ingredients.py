"""Buscador de ingredientes del catálogo para corregir la nevera (CA-10.2)."""

import json
import sqlite3

from fastapi.testclient import TestClient

from app.catalog import search_ingredients
from app.config import REPO_ROOT

INGREDIENTS = json.loads((REPO_ROOT / "data" / "ingredients.json").read_text("utf-8"))[
    "ingredients"
]


def _names(conn: sqlite3.Connection, q: str | None) -> list[str]:
    return [i.name for i in search_ingredients(conn, q)]


def test_CA_10_2_cala_proposes_the_catalog_names_that_contain_it(conn: sqlite3.Connection) -> None:
    # Primero los que empiezan por «cala»; «bacalao» también lo contiene.
    assert _names(conn, "cala") == ["calabacín", "calabaza", "bacalao"]


def test_CA_10_2_ignores_case_accents_and_surrounding_spaces(conn: sqlite3.Connection) -> None:
    assert _names(conn, "  CALABACIN ") == ["calabacín"]
    assert _names(conn, "champinon") == ["champiñón"]


def test_CA_10_2_only_catalog_ingredients_are_proposed(conn: sqlite3.Connection) -> None:
    catalog = {i["name"] for i in INGREDIENTS}
    assert _names(conn, "dragón") == []
    assert set(_names(conn, "a")) <= catalog
    assert _names(conn, "tomate") == ["tomate", "tomate frito"]


def test_CA_10_2_without_text_lists_the_whole_catalog(conn: sqlite3.Connection) -> None:
    names = _names(conn, None)
    assert len(names) == len(INGREDIENTS) == 68
    assert _names(conn, "") == _names(conn, "   ") == names


def test_CA_10_2_route_returns_catalog_ingredients(client: TestClient) -> None:
    response = client.get("/api/ingredients", params={"q": "cala"})
    assert response.status_code == 200
    ingredients = response.json()["ingredients"]
    assert [i["id"] for i in ingredients] == ["zucchini", "pumpkin", "cod"]
    by_id = {i["id"]: i for i in INGREDIENTS}
    for ingredient in ingredients:
        source = by_id[ingredient["id"]]
        assert ingredient["name"] == source["name"]
        assert ingredient["category"] == source["category"]
        assert ingredient["unit"] == source["unit"]


def test_CA_10_3_each_ingredient_is_proposed_once(client: TestClient) -> None:
    ids = [i["id"] for i in client.get("/api/ingredients").json()["ingredients"]]
    assert len(ids) == len(set(ids))
