"""Aplicación FastAPI. Arranque: `uv run uvicorn app.main:app`."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app import config, errors
from app.db import connect
from app.loader import init_db
from app.routes import ROUTERS

API_TITLE = "Recetario IA · api"
API_VERSION = "0.1.0"

# Errores de dominio → (estado HTTP, código del contrato).
_ERROR_STATUS: dict[type[errors.DomainError], tuple[int, str]] = {
    errors.RecipeNotFound: (404, "recipe_not_found"),
    errors.IngredientNotFound: (404, "ingredient_not_found"),
    errors.PlanNotFound: (404, "plan_not_found"),
    errors.PlanExists: (409, "plan_exists"),
    errors.NoCandidates: (409, "no_candidates"),
}


def _install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(NotImplementedError)
    async def not_implemented(_: Request, __: NotImplementedError) -> JSONResponse:
        return JSONResponse(status_code=501, content={"detail": {"code": "not_implemented"}})

    @app.exception_handler(errors.NotEnoughRecipes)
    async def not_enough(_: Request, exc: errors.NotEnoughRecipes) -> JSONResponse:
        detail = {"code": "not_enough_recipes", "available": exc.available, "needed": exc.needed}
        return JSONResponse(status_code=422, content={"detail": detail})

    @app.exception_handler(errors.DomainError)
    async def domain_error(_: Request, exc: errors.DomainError) -> JSONResponse:
        status, code = _ERROR_STATUS[type(exc)]
        return JSONResponse(status_code=status, content={"detail": {"code": code}})


def create_app(*, data_dir: Path | None = None, db_path: Path | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        path = db_path or config.db_path()
        path.parent.mkdir(parents=True, exist_ok=True)
        conn = connect(path)
        try:
            init_db(conn, data_dir or config.data_dir())
        finally:
            conn.close()
        app.state.db_path = path
        yield

    app = FastAPI(title=API_TITLE, version=API_VERSION, lifespan=lifespan)
    _install_error_handlers(app)
    for router in ROUTERS:
        app.include_router(router)
    return app


app = create_app()
