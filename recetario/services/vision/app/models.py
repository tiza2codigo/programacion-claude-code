"""Modelos Pydantic del servicio de visión: el contrato `contracts/openapi-vision.json` (D3).

`vision` no conoce el catálogo (D10): devuelve los nombres tal como los da el modelo y la API los
lleva al catálogo con `POST /api/ingredients/resolve`.
"""

from typing import Literal

from pydantic import BaseModel, ConfigDict


class VisionModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


HealthStatus = Literal["ok", "no-model", "ollama-down"]


class VisionHealth(VisionModel):
    """`ok`: Ollama responde y tiene el modelo; `no-model`: responde sin él; `ollama-down`: no
    responde (CA-08.2)."""

    status: HealthStatus
    model: str


class DetectResponse(VisionModel):
    """Nombres en bruto que ve el modelo, sin vacíos ni repetidos exactos."""

    names: list[str]


VisionErrorCode = Literal[
    "invalid_upload",
    "unsupported_image",
    "image_too_large",
    "bad_model_response",
    "ollama_down",
    "no_model",
    "vision_timeout",
]


class VisionErrorDetail(VisionModel):
    code: VisionErrorCode


class VisionErrorResponse(VisionModel):
    detail: VisionErrorDetail
