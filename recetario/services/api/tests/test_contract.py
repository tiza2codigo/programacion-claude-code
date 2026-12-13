"""El contrato de `contracts/` coincide con la API (D3)."""

from app.export_openapi import CONTRACT_PATH, render_openapi
from app.main import create_app

# Rutas de la sección 4 de la arquitectura que sirve `api`. Las de `/vision` son de otro servicio.
ARCHITECTURE_ROUTES = {
    ("GET", "/api/allergies"),
    ("PUT", "/api/allergies"),
    ("GET", "/api/recipes"),
    ("GET", "/api/recipes/{recipe_id}"),
    ("GET", "/api/ingredients"),
    ("POST", "/api/ingredients/resolve"),
    ("GET", "/api/plan"),
    ("POST", "/api/plan"),
    ("PATCH", "/api/plan"),
    ("POST", "/api/plan/example"),
    ("GET", "/api/plan/meals/{day}/{slot}/candidates"),
    ("POST", "/api/plan/meals/{day}/{slot}/swap"),
    ("POST", "/api/shopping-list"),
    ("POST", "/api/matches"),
    ("GET", "/api/health"),
}


def test_D3_contract_matches_api() -> None:
    assert CONTRACT_PATH.exists(), "Falta el contrato: uv run python -m app.export_openapi"
    assert CONTRACT_PATH.read_text("utf-8") == render_openapi(), (
        "El contrato no coincide con la API: exporta con `uv run python -m app.export_openapi`"
        " y regenera los tipos con `pnpm --filter @recetario/client generate`."
    )


def test_D3_api_serves_the_architecture_routes() -> None:
    paths = create_app().openapi()["paths"]
    served = {(method.upper(), path) for path, ops in paths.items() for method in ops}
    assert served == ARCHITECTURE_ROUTES


def test_D3_every_operation_has_a_stable_operation_id() -> None:
    paths = create_app().openapi()["paths"]
    ids = [op["operationId"] for ops in paths.values() for op in ops.values()]
    assert len(ids) == len(set(ids)) == len(ARCHITECTURE_ROUTES)
    assert all("_" not in i for i in ids), ids
