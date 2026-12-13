"""Errores de dominio. Las rutas los convierten en las respuestas del contrato."""

from app.domain import PLAN_SIZE


class DomainError(Exception):
    """Base de los errores que la API traduce a un código de `models.ErrorCode`."""


class RecipeNotFound(DomainError):
    def __init__(self, recipe_id: str) -> None:
        super().__init__(recipe_id)
        self.recipe_id = recipe_id


class IngredientNotFound(DomainError):
    def __init__(self, ingredient_id: str) -> None:
        super().__init__(ingredient_id)
        self.ingredient_id = ingredient_id


class PlanNotFound(DomainError):
    """No hay plan de la casa (404)."""


class PlanExists(DomainError):
    """Ya hay un plan y no se ha pedido sustituirlo (409, CA-03.6)."""


class NoCandidates(DomainError):
    """No queda ninguna receta válida sin usar para el hueco (409, CA-04.4)."""


class NotEnoughRecipes(DomainError):
    """Menos de 14 recetas cumplen las preferencias (422, CA-03.5)."""

    def __init__(self, available: int, needed: int = PLAN_SIZE) -> None:
        super().__init__(f"{available}/{needed}")
        self.available = available
        self.needed = needed
