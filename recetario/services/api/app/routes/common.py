"""Piezas comunes de las rutas: respuestas de error documentadas en el contrato."""

from typing import Any

from app.models import ErrorResponse, NotEnoughRecipesResponse


def error(description: str) -> dict[str, Any]:
    return {"model": ErrorResponse, "description": description}


NOT_IMPLEMENTED: dict[int | str, dict[str, Any]] = {
    501: error("Todavía sin implementar (esqueleto de T0)."),
}
RECIPE_NOT_FOUND = {404: error("`recipe_not_found`: la receta no existe.")}
INGREDIENT_NOT_FOUND = {
    404: error("`ingredient_not_found`: algún id no es un ingrediente del catálogo.")
}
PLAN_NOT_FOUND = {404: error("`plan_not_found`: la casa no tiene plan.")}
PLAN_EXISTS = {409: error("`plan_exists`: ya hay un plan y `replace` es falso (CA-03.6).")}
NO_CANDIDATES = {409: error("`no_candidates`: no quedan recetas válidas sin usar (CA-04.4).")}
NOT_ENOUGH_RECIPES: dict[int | str, dict[str, Any]] = {
    422: {
        "model": NotEnoughRecipesResponse,
        "description": "`not_enough_recipes`: cumplen menos de 14 recetas (CA-03.5).",
    }
}
