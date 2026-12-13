"""Única salida de red del servicio de visión: Ollama (D11, D15, RNF-1).

La imagen llega en memoria y se envía en base64 dentro de `POST /api/chat`; aquí no se escribe en
disco ni se registra (D12). Ollama devuelve JSON con el esquema `NAMES_SCHEMA` (salida
estructurada), así que no hace falta adivinar dónde empieza la lista.
"""

import base64
import json
import logging
import time
from typing import Any

import httpx

from app import config

logger = logging.getLogger("vision.ollama")

HEALTH_TIMEOUT_SECONDS = 5.0
CONNECT_TIMEOUT_SECONDS = 5.0
MAX_NAMES = 25
MAX_NAME_LENGTH = 60

NAMES_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        # El tope de elementos lo aplica Ollama al generar: corta los bucles del modelo.
        "ingredients": {"type": "array", "items": {"type": "string"}, "maxItems": MAX_NAMES},
    },
    "required": ["ingredients"],
}

# Con temperatura 0, los modelos pequeños (qwen3-vl:2b) a veces repiten el mismo nombre sin fin
# hasta agotar el tiempo. La penalización por repetición lo evita y el tope de tokens acota el peor
# caso (~300 tokens) por debajo del tiempo límite de D13.
GENERATION_OPTIONS: dict[str, Any] = {"temperature": 0, "repeat_penalty": 1.3, "num_predict": 300}

PROMPT = (
    "Mira la foto de una nevera, una despensa o una encimera y enumera los alimentos que se ven. "
    "Escribe cada alimento con su nombre común en español, en singular y en minúsculas "
    "(por ejemplo: «huevo», «leche», «pimiento», «yogur»), sin marcas, cantidades, colores ni "
    "envases. No incluyas lo que no sea comida. Si dudas de un alimento, no lo pongas. "
    "Si no se ve ningún alimento, devuelve la lista vacía. "
    'Responde solo con JSON: {"ingredients": ["...", "..."]}.'
)


class OllamaError(Exception):
    """Base de los fallos al hablar con Ollama; las rutas los convierten en códigos."""


class OllamaDown(OllamaError):
    """Ollama no responde."""


class ModelMissing(OllamaError):
    """Ollama responde pero no tiene el modelo configurado."""


class OllamaTimeout(OllamaError):
    """Ollama no ha contestado dentro del tiempo límite (D13)."""


class BadModelResponse(OllamaError):
    """La respuesta no trae la lista de ingredientes con el esquema pedido."""


def _same_model(name: str, wanted: str) -> bool:
    """`qwen3-vl` es `qwen3-vl:latest` para Ollama."""

    def full(n: str) -> str:
        return n if ":" in n else f"{n}:latest"

    return full(name) == full(wanted)


async def model_status() -> str:
    """`ok`, `no-model` u `ollama-down` (CA-08.2)."""
    try:
        async with httpx.AsyncClient(base_url=config.ollama_url()) as client:
            response = await client.get("/api/tags", timeout=HEALTH_TIMEOUT_SECONDS)
            response.raise_for_status()
            models = response.json().get("models", [])
    except (httpx.HTTPError, ValueError, AttributeError):
        return "ollama-down"
    wanted = config.model()
    names = [m.get("name") or m.get("model") or "" for m in models if isinstance(m, dict)]
    return "ok" if any(_same_model(n, wanted) for n in names) else "no-model"


def clean_names(raw: Any) -> list[str]:
    """Textos del modelo sin vacíos ni repetidos exactos, con un máximo de nombres y de largo."""
    if not isinstance(raw, list):
        raise BadModelResponse("ingredients no es una lista")
    names: list[str] = []
    for item in raw:
        if not isinstance(item, str):
            continue
        name = " ".join(item.split())[:MAX_NAME_LENGTH]
        if name and name not in names:
            names.append(name)
    return names[:MAX_NAMES]


async def detect_names(image: bytes) -> list[str]:
    """Pide a Ollama los alimentos de la foto y devuelve sus nombres en bruto."""
    payload = {
        "model": config.model(),
        "stream": False,
        "format": NAMES_SCHEMA,
        "options": GENERATION_OPTIONS,
        "messages": [
            {
                "role": "user",
                "content": PROMPT,
                "images": [base64.b64encode(image).decode("ascii")],
            }
        ],
    }
    timeout = httpx.Timeout(config.ollama_timeout(), connect=CONNECT_TIMEOUT_SECONDS)
    started = time.monotonic()
    try:
        async with httpx.AsyncClient(base_url=config.ollama_url(), timeout=timeout) as client:
            response = await client.post("/api/chat", json=payload)
    except httpx.TimeoutException as exc:
        raise OllamaTimeout() from exc
    except httpx.HTTPError as exc:
        raise OllamaDown() from exc
    finally:
        payload.clear()  # la copia en base64 de la foto no sobrevive a la llamada (D12)

    if response.status_code == 404:
        raise ModelMissing()
    if response.status_code != 200:
        logger.warning("Ollama ha respondido %s", response.status_code)
        raise OllamaDown()
    try:
        content = response.json()["message"]["content"]
        names = clean_names(json.loads(content)["ingredients"])
    except (ValueError, KeyError, TypeError) as exc:
        raise BadModelResponse() from exc
    # Solo se registra cuánto ha tardado y cuántos nombres hay: ni la foto ni la respuesta.
    logger.info("Ollama: %d nombres en %.1f s", len(names), time.monotonic() - started)
    return names
