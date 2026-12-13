"""Ollama simulado con respx en `http://localhost:11434` e imágenes generadas en el test (D21)."""

import json
import os
import random
import struct
import sys
import zlib
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

import pytest
import respx
from fastapi.testclient import TestClient

from app.main import create_app

OLLAMA_URL = "http://localhost:11434"
MODEL = "qwen3-vl:2b-instruct"


def make_png(width: int = 8, height: int = 8, *, seed: int = 0) -> bytes:
    """PNG RGB válido con píxeles aleatorios (no se comprime: el tamaño es ~3 × ancho × alto)."""
    rng = random.Random(seed)
    rows = b"".join(b"\x00" + rng.randbytes(width * 3) for _ in range(height))

    def chunk(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + kind
            + data
            + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(rows, 0))
        + chunk(b"IEND", b"")
    )


def chat_reply(ingredients: list[Any] | None = None, content: str | None = None) -> dict:
    """Respuesta de `POST /api/chat` sin streaming, como la de Ollama."""
    text = content if content is not None else json.dumps({"ingredients": ingredients or []})
    return {
        "model": MODEL,
        "created_at": "2026-12-13T10:00:00Z",
        "message": {"role": "assistant", "content": text},
        "done": True,
        "done_reason": "stop",
    }


def tags_reply(*names: str) -> dict:
    return {"models": [{"name": n, "model": n} for n in names]}


@pytest.fixture(autouse=True)
def vision_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OLLAMA_URL", OLLAMA_URL)
    monkeypatch.delenv("OLLAMA_HOST", raising=False)
    monkeypatch.delenv("VISION_MODEL", raising=False)
    monkeypatch.delenv("VISION_OLLAMA_TIMEOUT", raising=False)
    monkeypatch.delenv("VISION_MAX_IMAGE_BYTES", raising=False)


@pytest.fixture
def ollama() -> Iterator[respx.MockRouter]:
    """Cualquier petición que no vaya a una ruta simulada de Ollama hace fallar el test."""
    with respx.mock(base_url=OLLAMA_URL, assert_all_called=False) as router:
        yield router


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(create_app()) as test_client:
        yield test_client


# --- Vigilancia del sistema de ficheros y de la red con audit hooks (CA-09.5, RNF-1) ---------

_WRITE_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_TRUNC


@dataclass
class Watch:
    active: bool = False
    writes: list[str] = field(default_factory=list)
    connects: list[str] = field(default_factory=list)


_WATCH = Watch()


def _audit(event: str, args: tuple[Any, ...]) -> None:
    if not _WATCH.active:
        return
    if event == "open":
        path, mode, flags = args
        writing = (isinstance(mode, str) and any(c in mode for c in "wax+")) or (
            isinstance(flags, int) and flags & _WRITE_FLAGS
        )
        if writing:
            _WATCH.writes.append(str(path))
    elif event in {"os.rename", "os.replace", "os.link", "os.symlink", "os.mkdir"}:
        _WATCH.writes.append(f"{event} {args[:2]}")
    elif event == "socket.connect":
        _WATCH.connects.append(repr(args[1]))


sys.addaudithook(_audit)


@pytest.fixture
def watch() -> Iterator[Watch]:
    """Registra las escrituras en disco y las conexiones de red mientras está activo."""
    _WATCH.writes.clear()
    _WATCH.connects.clear()
    _WATCH.active = True
    try:
        yield _WATCH
    finally:
        _WATCH.active = False
