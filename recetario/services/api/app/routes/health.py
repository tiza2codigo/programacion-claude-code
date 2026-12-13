"""`/api/health`. Es la única ruta que ya responde: la usan el healthcheck y «Probar conexión»."""

from fastapi import APIRouter

from app.models import Health

router = APIRouter(prefix="/api/health", tags=["health"])


@router.get("", operation_id="getHealth")
def get_health() -> Health:
    """Estado de la API (CA-08.2)."""
    return Health()
