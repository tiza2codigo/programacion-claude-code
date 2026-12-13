"""Configuración del servicio de visión con variables de entorno (D11, D12, D13).

- `OLLAMA_URL`: dirección de Ollama. Si no está, se usa `OLLAMA_HOST` (la variable de Ollama, que
  puede venir sin esquema ni puerto, como `127.0.0.1` o `localhost:11434`). En Compose,
  `http://ollama:11434`.
- `VISION_MODEL`: modelo de visión de Ollama.
- `VISION_OLLAMA_TIMEOUT`: segundos que se espera a Ollama (el cliente espera 60).
- `VISION_MAX_IMAGE_BYTES`: tamaño máximo de la foto, que se guarda solo en memoria.
"""

import os
from urllib.parse import urlsplit

DEFAULT_OLLAMA_URL = "http://ollama:11434"
DEFAULT_MODEL = "qwen3-vl:2b-instruct"
DEFAULT_TIMEOUT_SECONDS = 50.0
DEFAULT_MAX_IMAGE_BYTES = 10 * 1024 * 1024
OLLAMA_DEFAULT_PORT = 11434


def normalize_ollama_url(value: str) -> str:
    """`localhost` → `http://localhost:11434`; sin la barra final.

    `0.0.0.0` es la dirección en la que escucha Ollama, no a la que se llama: se cambia por
    `127.0.0.1`.
    """
    value = value.strip().rstrip("/")
    if "://" not in value:
        value = f"http://{value}"
    parts = urlsplit(value)
    host = parts.hostname or "localhost"
    if host == "0.0.0.0":
        host = "127.0.0.1"
    if ":" in host:  # IPv6
        host = f"[{host}]"
    port = parts.port or OLLAMA_DEFAULT_PORT
    return f"{parts.scheme}://{host}:{port}{parts.path}"


def ollama_url() -> str:
    value = os.environ.get("OLLAMA_URL") or os.environ.get("OLLAMA_HOST") or DEFAULT_OLLAMA_URL
    return normalize_ollama_url(value)


def model() -> str:
    return os.environ.get("VISION_MODEL") or DEFAULT_MODEL


def ollama_timeout() -> float:
    return float(os.environ.get("VISION_OLLAMA_TIMEOUT") or DEFAULT_TIMEOUT_SECONDS)


def max_image_bytes() -> int:
    return int(os.environ.get("VISION_MAX_IMAGE_BYTES") or DEFAULT_MAX_IMAGE_BYTES)
