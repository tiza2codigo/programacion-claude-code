"""Rutas `/api/recipes` (B1): catálogo filtrado y receta para unas raciones."""

import json

import pytest
from fastapi.testclient import TestClient

from app.config import REPO_ROOT

RECIPES = json.loads((REPO_ROOT / "data" / "recipes.json").read_text("utf-8"))


def test_CA_01_1_catalog_without_filters_lists_120_recipes(client: TestClient) -> None:
    response = client.get("/api/recipes")
    assert response.status_code == 200
    recipes = response.json()["recipes"]
    assert len(recipes) == 120
    first = recipes[0]
    data = RECIPES[0]
    # Título tal cual en `data/`; dificultad y etiquetas como códigos que traduce el cliente.
    assert first == {
        "id": data["id"],
        "title": data["title"],
        "servings": data["servings"],
        "time_minutes": data["time_minutes"],
        "difficulty": data["difficulty"],
        "tags": sorted(data["tags"]),
    }


def test_CA_01_2_search_route_ignores_case_and_accents(client: TestClient) -> None:
    lower = client.get("/api/recipes", params={"q": "arroz"}).json()["recipes"]
    upper = client.get("/api/recipes", params={"q": "ÁRROZ"}).json()["recipes"]
    assert lower and lower == upper
    assert all("arroz" in r["title"].lower() for r in lower)


def test_CA_01_3_tags_route_combines_with_and(client: TestClient) -> None:
    response = client.get("/api/recipes", params={"tags": ["vegan", "gluten-free"]})
    recipes = response.json()["recipes"]
    assert len(recipes) == 36
    assert all({"vegan", "gluten-free"} <= set(r["tags"]) for r in recipes)


def test_CA_01_4_max_minutes_route(client: TestClient) -> None:
    recipes = client.get("/api/recipes", params={"max_minutes": 30}).json()["recipes"]
    assert recipes and all(r["time_minutes"] <= 30 for r in recipes)
    assert len(recipes) == sum(1 for r in RECIPES if r["time_minutes"] <= 30)


def test_CA_01_4_max_minutes_must_be_positive(client: TestClient) -> None:
    assert client.get("/api/recipes", params={"max_minutes": 0}).status_code == 422


def test_CA_01_3_filters_with_no_match_return_an_empty_list(client: TestClient) -> None:
    response = client.get(
        "/api/recipes", params={"q": "arroz", "tags": ["dessert"], "max_minutes": 5}
    )
    assert response.status_code == 200
    assert response.json() == {"recipes": []}


def test_CA_02_1_route_chicken_stew_for_2_servings(client: TestClient) -> None:
    response = client.get("/api/recipes/r034", params={"servings": 2})
    assert response.status_code == 200
    body = response.json()
    assert (body["title"], body["servings"], body["recipe_servings"]) == ("Guiso de pollo", 2, 6)
    chicken = next(i for i in body["ingredients"] if i["ingredient_id"] == "chicken")
    assert chicken["quantity"] == 250
    assert chicken["unit"] == "g"


def test_CA_02_2_route_returns_ingredients_and_steps_in_order(client: TestClient) -> None:
    body = client.get("/api/recipes/r034").json()
    data = next(r for r in RECIPES if r["id"] == "r034")
    assert body["servings"] == body["recipe_servings"] == 6
    assert [i["ingredient_id"] for i in body["ingredients"]] == [
        i["ingredient_id"] for i in data["ingredients"]
    ]
    assert all(i["name"] and i["missing"] is None for i in body["ingredients"])
    assert body["steps"] == data["steps"]


def test_CA_02_3_route_marks_basics(client: TestClient) -> None:
    body = client.get("/api/recipes/r034").json()
    flags = {i["ingredient_id"]: i["is_basic"] for i in body["ingredients"]}
    assert flags["chicken"] is False
    assert any(i["is_basic"] and i["category"] == "spices" for i in body["ingredients"])


@pytest.mark.parametrize("servings", [1, 4, 9])
def test_CA_02_4_route_recalculates_every_quantity(client: TestClient, servings: int) -> None:
    base = client.get("/api/recipes/r034").json()
    scaled = client.get("/api/recipes/r034", params={"servings": servings}).json()
    assert [i["quantity"] for i in scaled["ingredients"]] == pytest.approx(
        [i["quantity"] * servings / base["recipe_servings"] for i in base["ingredients"]]
    )


def test_CA_02_4_servings_must_be_positive(client: TestClient) -> None:
    assert client.get("/api/recipes/r034", params={"servings": 0}).status_code == 422


def test_CA_02_2_unknown_recipe_returns_404(client: TestClient) -> None:
    response = client.get("/api/recipes/r999")
    assert response.status_code == 404
    assert response.json() == {"detail": {"code": "recipe_not_found"}}
