"""Modelos Pydantic de la API. Son el contrato (D3): se exportan a `contracts/openapi-api.json`.

Las cantidades son exactas (D8): el cliente las formatea y traduce los códigos.
"""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.domain import PLAN_SIZE, CategoryId, Day, Difficulty, PlanTag, Slot, Tag, Unit


class ApiModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- Errores ---------------------------------------------------------------------------------

ErrorCode = Literal[
    "not_implemented",
    "recipe_not_found",
    "ingredient_not_found",
    "plan_not_found",
    "plan_exists",
    "no_candidates",
]


class ErrorDetail(ApiModel):
    code: ErrorCode


class ErrorResponse(ApiModel):
    detail: ErrorDetail


class NotEnoughRecipesDetail(ApiModel):
    code: Literal["not_enough_recipes"] = "not_enough_recipes"
    available: int = Field(ge=0)
    needed: int = PLAN_SIZE


class NotEnoughRecipesResponse(ApiModel):
    """422 de `POST /api/plan` (CA-03.5): cuántas recetas cumplen y cuántas hacen falta."""

    detail: NotEnoughRecipesDetail


# --- Catálogo --------------------------------------------------------------------------------


class Ingredient(ApiModel):
    id: str
    name: str
    category: CategoryId
    unit: Unit
    is_basic: bool


class IngredientList(ApiModel):
    ingredients: list[Ingredient]


class ResolveRequest(ApiModel):
    names: list[str]


class ResolveResponse(ApiModel):
    """Ingredientes del catálogo, sin básicos ni repetidos (CA-09.2–09.4)."""

    ingredients: list[Ingredient]


class RecipeSummary(ApiModel):
    id: str
    title: str
    servings: int
    time_minutes: int
    difficulty: Difficulty
    tags: list[Tag]


class RecipeList(ApiModel):
    recipes: list[RecipeSummary]


class RecipeIngredient(ApiModel):
    ingredient_id: str
    name: str
    category: CategoryId
    quantity: float = Field(description="Cantidad escalada a `servings`, sin redondear.")
    unit: Unit
    is_basic: bool
    missing: bool | None = Field(
        default=None,
        description="Si no está en la nevera enviada; `null` si no se envía nevera (CA-11.7).",
    )


class RecipeDetail(ApiModel):
    id: str
    title: str
    servings: int = Field(description="Raciones a las que se han escalado las cantidades.")
    recipe_servings: int = Field(description="Raciones originales de la receta en `data/`.")
    time_minutes: int
    difficulty: Difficulty
    tags: list[Tag]
    ingredients: list[RecipeIngredient]
    steps: list[str]


# --- Plan de la casa -------------------------------------------------------------------------


class PlanPrefs(ApiModel):
    tags: list[PlanTag] = Field(default_factory=list)
    max_minutes: int | None = Field(default=None, gt=0)


class PlanMeal(ApiModel):
    recipe_id: str
    title: str
    time_minutes: int
    tags: list[Tag]


class PlanDay(ApiModel):
    day: Day
    lunch: PlanMeal
    dinner: PlanMeal


class Plan(ApiModel):
    week_start: date | None = None
    servings: int = Field(gt=0)
    prefs: PlanPrefs
    seed: int | None = None
    updated_at: datetime
    days: list[PlanDay] = Field(min_length=7, max_length=7)


class PlanCreate(ApiModel):
    prefs: PlanPrefs = Field(default_factory=PlanPrefs)
    servings: int = Field(default=2, gt=0)
    seed: int | None = None
    replace: bool = False


class PlanUpdate(ApiModel):
    servings: int = Field(gt=0)


class SwapRequest(ApiModel):
    recipe_id: str | None = Field(
        default=None,
        description="Receta elegida de la lista; `null` para una propuesta automática.",
    )
    seed: int | None = None


class Candidates(ApiModel):
    day: Day
    slot: Slot
    recipes: list[RecipeSummary]


# --- Alergias de la casa ---------------------------------------------------------------------


class Allergies(ApiModel):
    """Alergias de la casa (HU-12). `PUT` sustituye la lista entera: gana el último cambio."""

    ingredient_ids: list[str] = Field(
        description="Ids de ingredientes del catálogo, también básicos (CA-12.3)."
    )


# --- Lista de la compra ----------------------------------------------------------------------


class ShoppingListRequest(ApiModel):
    fridge: list[str] = Field(default_factory=list, description="Ids de la nevera confirmada.")


class ShoppingItem(ApiModel):
    ingredient_id: str
    name: str
    quantity: float = Field(description="Total semanal exacto; `unit` ya va redondeado arriba.")
    unit: Unit


class ShoppingGroup(ApiModel):
    category: CategoryId
    name: str = Field(description="`name` de la categoría en `data/`.")
    aisle_order: int
    items: list[ShoppingItem]


class ShoppingList(ApiModel):
    groups: list[ShoppingGroup]
    removed_by_fridge: int = Field(
        ge=0, description="Ingredientes quitados por estar en la nevera (CA-07.3)."
    )


# --- Recetas con lo que hay ------------------------------------------------------------------


class MatchesRequest(ApiModel):
    fridge: list[str] = Field(default_factory=list)
    tags: list[Tag] = Field(default_factory=list)
    max_minutes: int | None = Field(default=None, gt=0)


class MissingIngredient(ApiModel):
    ingredient_id: str
    name: str


class Match(ApiModel):
    recipe: RecipeSummary
    missing: list[MissingIngredient]


class Matches(ApiModel):
    possible: list[Match]
    almost: list[Match]


# --- Salud -----------------------------------------------------------------------------------


class Health(ApiModel):
    status: Literal["ok"] = "ok"
