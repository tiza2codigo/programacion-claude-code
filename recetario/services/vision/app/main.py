"""Servicio de visión. Arranque: `uv run uvicorn app.main:app`.

No conoce el catálogo ni la API (D10): si se cae, el resto de la app sigue funcionando (RNF-3).
"""

from fastapi import FastAPI

from app.routes import router

VISION_TITLE = "Recetario IA · vision"
VISION_VERSION = "0.1.0"


def create_app() -> FastAPI:
    app = FastAPI(title=VISION_TITLE, version=VISION_VERSION)
    app.include_router(router)
    return app


app = create_app()
