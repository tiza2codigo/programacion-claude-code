"""`/api/shopping-list` (B3). La nevera viaja en el cuerpo y no se guarda (R5)."""

import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends

from app import plan_store, shopping
from app.db import get_conn
from app.models import ShoppingList, ShoppingListRequest
from app.routes.common import NOT_IMPLEMENTED, PLAN_NOT_FOUND

router = APIRouter(prefix="/api/shopping-list", tags=["shopping"], responses=NOT_IMPLEMENTED)

Conn = Annotated[sqlite3.Connection, Depends(get_conn)]


@router.post("", operation_id="buildShoppingList", responses=PLAN_NOT_FOUND)
def build_shopping_list(conn: Conn, body: ShoppingListRequest) -> ShoppingList:
    """Lista del plan de la casa por pasillos, sin lo que hay en la nevera (CA-06, CA-07)."""
    return shopping.build_shopping_list(conn, plan_store.load_plan(conn), body.fridge)
