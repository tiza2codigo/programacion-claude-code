"""`/api/matches`: recetas con lo que hay (B4). La nevera viaja en el cuerpo (R5)."""

import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends

from app import matcher
from app.db import get_conn
from app.models import Matches, MatchesRequest
from app.routes.common import NOT_IMPLEMENTED

router = APIRouter(prefix="/api/matches", tags=["matches"], responses=NOT_IMPLEMENTED)

Conn = Annotated[sqlite3.Connection, Depends(get_conn)]


@router.post("", operation_id="findMatches")
def find_matches(conn: Conn, body: MatchesRequest) -> Matches:
    """Recetas posibles y «Te falta poco», con lo que falta en cada una (CA-11, CA-12.4)."""
    return matcher.find_matches(conn, body.fridge, body.tags, body.max_minutes)
