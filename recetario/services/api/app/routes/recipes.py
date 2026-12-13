"""`/api/recipes` (B1)."""

import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.catalog import scaled_recipe
from app.db import get_conn
from app.domain import Tag
from app.filters import eligible_recipes
from app.models import RecipeDetail, RecipeIngredient, RecipeList, RecipeSummary
from app.routes.common import NOT_IMPLEMENTED, RECIPE_NOT_FOUND

router = APIRouter(prefix="/api/recipes", tags=["recipes"], responses=NOT_IMPLEMENTED)

Conn = Annotated[sqlite3.Connection, Depends(get_conn)]


@router.get("", operation_id="listRecipes")
def list_recipes(
    conn: Conn,
    q: Annotated[str | None, Query(description="Texto del título (CA-01.2).")] = None,
    tags: Annotated[list[Tag], Query(description="Todas deben cumplirse (CA-01.3).")] = [],  # noqa: B006
    max_minutes: Annotated[int | None, Query(gt=0)] = None,
) -> RecipeList:
    """Catálogo filtrado (CA-01, CA-12.1, CA-12.3)."""
    recipes = eligible_recipes(conn, q=q, tags=tags, max_minutes=max_minutes)
    return RecipeList(
        recipes=[
            RecipeSummary(
                id=r.id,
                title=r.title,
                servings=r.servings,
                time_minutes=r.time_minutes,
                difficulty=r.difficulty,
                tags=list(r.tags),
            )
            for r in recipes
        ]
    )


@router.get("/{recipe_id}", operation_id="getRecipe", responses=RECIPE_NOT_FOUND)
def get_recipe(
    conn: Conn,
    recipe_id: str,
    servings: Annotated[int | None, Query(gt=0, description="Por defecto, las de la receta.")] = (
        None
    ),
    fridge: Annotated[list[str], Query(description="Ids de la nevera (CA-11.7).")] = [],  # noqa: B006
) -> RecipeDetail:
    """Receta escalada, con básicos y ausentes marcados (CA-02, CA-11.7)."""
    if fridge:
        # Los ingredientes ausentes según la nevera (CA-11.7) llegan en otra entrega de B1.
        raise NotImplementedError
    scaled = scaled_recipe(conn, recipe_id, servings)
    recipe = scaled.recipe
    return RecipeDetail(
        id=recipe.id,
        title=recipe.title,
        servings=scaled.servings,
        recipe_servings=recipe.servings,
        time_minutes=recipe.time_minutes,
        difficulty=recipe.difficulty,
        tags=list(recipe.tags),
        ingredients=[
            RecipeIngredient(
                ingredient_id=i.ingredient_id,
                name=i.name,
                category=i.category,
                quantity=i.quantity,
                unit=i.unit,
                is_basic=i.is_basic,
            )
            for i in scaled.ingredients
        ],
        steps=list(recipe.steps),
    )
