"""Esqueleto de T0: cada ruta existe, valida su entrada y responde `501` hasta su tarea (D3)."""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.test_contract import ARCHITECTURE_ROUTES

# Peticiones válidas para cada ruta, con datos de `data/`.
# `GET /api/recipes/{id}` sigue en 501 solo cuando se envía la nevera (CA-11.7, pendiente).
UNIMPLEMENTED: list[tuple[str, str, str, dict[str, Any]]] = [
    (
        "GET",
        "/api/recipes/{recipe_id}",
        "/api/recipes/r034",
        {"params": {"servings": 2, "fridge": ["chicken"]}},
    ),
]

# Rutas ya implementadas; sus tests están en el fichero de su tarea.
IMPLEMENTED: set[tuple[str, str]] = {
    ("GET", "/api/health"),
    # B1 (tests/test_recipes_routes.py)
    ("GET", "/api/recipes"),
    # B2 (tests/test_plan.py)
    ("GET", "/api/plan"),
    ("POST", "/api/plan"),
    ("PATCH", "/api/plan"),
    ("POST", "/api/plan/example"),
    ("GET", "/api/plan/meals/{day}/{slot}/candidates"),
    ("POST", "/api/plan/meals/{day}/{slot}/swap"),
    # B3 (tests/test_shopping.py)
    ("POST", "/api/shopping-list"),
    # HU-12 (tests/test_allergies.py)
    ("GET", "/api/allergies"),
    ("PUT", "/api/allergies"),
    # Resolución de nombres (tests/test_resolve.py) y B4 (tests/test_matches.py)
    ("POST", "/api/ingredients/resolve"),
    ("POST", "/api/matches"),
    # HU-10 (tests/test_ingredients.py)
    ("GET", "/api/ingredients"),
}


@pytest.mark.parametrize(
    ("method", "url", "kwargs"),
    [(m, url, kw) for m, _, url, kw in UNIMPLEMENTED],
    ids=[f"{m} {route}" for m, route, _, _ in UNIMPLEMENTED],
)
def test_D3_unimplemented_routes_respond_501(
    client: TestClient, method: str, url: str, kwargs: dict[str, Any]
) -> None:
    response = client.request(method, url, **kwargs)
    assert response.status_code == 501, response.text
    assert response.json() == {"detail": {"code": "not_implemented"}}


def test_D3_every_route_is_checked() -> None:
    checked = {(m, route) for m, route, _, _ in UNIMPLEMENTED} | IMPLEMENTED
    assert checked == ARCHITECTURE_ROUTES


def test_D3_routes_validate_input_before_responding(client: TestClient) -> None:
    assert client.get("/api/plan/meals/someday/dinner/candidates").status_code == 422
    assert client.patch("/api/plan", json={"servings": 0}).status_code == 422
    assert client.get("/api/recipes", params={"tags": ["spicy"]}).status_code == 422


def test_CA_08_2_api_health_reports_ok(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
