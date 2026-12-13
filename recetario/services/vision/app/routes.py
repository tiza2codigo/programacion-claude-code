"""`/vision/health` y `/vision/detect` (V1)."""

import logging
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app import config, ollama_client, upload
from app.models import DetectResponse, VisionErrorResponse, VisionHealth

logger = logging.getLogger("vision")

router = APIRouter(prefix="/vision", tags=["vision"])


def _error(description: str) -> dict[str, Any]:
    return {"model": VisionErrorResponse, "description": description}


DETECT_ERRORS: dict[int | str, dict[str, Any]] = {
    413: _error("`image_too_large`: la foto pasa del tamaño máximo."),
    415: _error("`unsupported_image`: no es JPEG, PNG ni WebP."),
    422: _error("`invalid_upload`: falta el campo `image` o el cuerpo no es multipart."),
    502: _error("`bad_model_response`: el modelo no ha devuelto la lista de ingredientes."),
    503: _error("`ollama_down` u `no_model`: el servicio de visión no puede analizar fotos."),
    504: _error("`vision_timeout`: Ollama no ha contestado a tiempo (CA-09.6)."),
}

DETECT_BODY: dict[str, Any] = {
    "requestBody": {
        "required": True,
        "content": {
            "multipart/form-data": {
                "schema": {
                    "type": "object",
                    "properties": {"image": {"type": "string", "format": "binary"}},
                    "required": ["image"],
                }
            }
        },
    }
}

_OLLAMA_ERRORS: dict[type[ollama_client.OllamaError], tuple[int, str]] = {
    ollama_client.OllamaTimeout: (504, "vision_timeout"),
    ollama_client.OllamaDown: (503, "ollama_down"),
    ollama_client.ModelMissing: (503, "no_model"),
    ollama_client.BadModelResponse: (502, "bad_model_response"),
}


def _error_response(status: int, code: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"detail": {"code": code}})


@router.get("/health", operation_id="visionHealth")
async def health() -> VisionHealth:
    """Si Ollama responde y tiene el modelo configurado (CA-08.2)."""
    return VisionHealth(status=await ollama_client.model_status(), model=config.model())  # type: ignore[arg-type]


@router.post(
    "/detect",
    operation_id="detectIngredients",
    responses=DETECT_ERRORS,
    openapi_extra=DETECT_BODY,
)
async def detect(request: Request) -> DetectResponse:
    """Foto (campo `image`) → nombres que ve el modelo. La foto no se guarda (CA-09.5)."""
    limit = config.max_image_bytes()
    body = bytearray()
    image = bytearray()
    try:
        body = await upload.read_body(
            request.stream(),
            request.headers.get("content-length"),
            limit + upload.MULTIPART_OVERHEAD,
        )
        image = upload.extract_image(request.headers.get("content-type"), body, limit)
        body.clear()
        names = await ollama_client.detect_names(bytes(image))
    except upload.UploadError as exc:
        return _error_response(exc.status, exc.code)  # type: ignore[return-value]
    except ollama_client.OllamaError as exc:
        status, code = _OLLAMA_ERRORS[type(exc)]
        logger.warning("Análisis fallido: %s", code)
        return _error_response(status, code)  # type: ignore[return-value]
    finally:
        # Ni la foto ni el cuerpo sobreviven a la petición, haya ido bien o mal (CA-09.5, D12).
        body.clear()
        image.clear()
    return DetectResponse(names=names)
