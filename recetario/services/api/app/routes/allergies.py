"""`/api/allergies`: las alergias de la casa (HU-12)."""

import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends

from app import allergies
from app.db import get_conn
from app.models import Allergies
from app.routes.common import INGREDIENT_NOT_FOUND, NOT_IMPLEMENTED

router = APIRouter(prefix="/api/allergies", tags=["allergies"], responses=NOT_IMPLEMENTED)

Conn = Annotated[sqlite3.Connection, Depends(get_conn)]


@router.get("", operation_id="getAllergies")
def get_allergies(conn: Conn) -> Allergies:
    """Alergias guardadas de la casa, iguales en todos los dispositivos (CA-12.5)."""
    return Allergies(ingredient_ids=allergies.load_allergies(conn))


@router.put("", operation_id="putAllergies", responses=INGREDIENT_NOT_FOUND)
def put_allergies(conn: Conn, body: Allergies) -> Allergies:
    """Sustituye las alergias de la casa (CA-12.5). Se aplican a todas las recetas (D6)."""
    return Allergies(ingredient_ids=allergies.save_allergies(conn, body.ingredient_ids))
