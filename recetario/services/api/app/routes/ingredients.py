"""`/api/ingredients` (B1)."""

import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app import domain
from app.catalog import search_ingredients
from app.db import get_conn
from app.models import Ingredient, IngredientList, ResolveRequest, ResolveResponse
from app.resolve import resolve_names
from app.routes.common import NOT_IMPLEMENTED

router = APIRouter(prefix="/api/ingredients", tags=["ingredients"], responses=NOT_IMPLEMENTED)

Conn = Annotated[sqlite3.Connection, Depends(get_conn)]


@router.get("", operation_id="listIngredients")
def list_ingredients(
    conn: Conn,
    q: Annotated[str | None, Query(description="Parte del nombre (CA-10.2).")] = None,
) -> IngredientList:
    """Autocompletar ingredientes del catálogo (CA-10.2)."""
    return IngredientList(ingredients=[_ingredient(i) for i in search_ingredients(conn, q)])


@router.post("/resolve", operation_id="resolveIngredients")
def resolve_ingredients(conn: Conn, body: ResolveRequest) -> ResolveResponse:
    """Nombres del modelo → ingredientes del catálogo, sin básicos ni repetidos (CA-09.2–09.4)."""
    return ResolveResponse(ingredients=[_ingredient(i) for i in resolve_names(conn, body.names)])


def _ingredient(i: domain.Ingredient) -> Ingredient:
    return Ingredient(id=i.id, name=i.name, category=i.category, unit=i.unit, is_basic=i.is_basic)
