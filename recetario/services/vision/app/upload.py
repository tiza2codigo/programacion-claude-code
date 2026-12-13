"""Lectura de la foto de `multipart/form-data` solo en memoria (R4, CA-09.5, D12).

`UploadFile` de Starlette guarda los ficheros en un `SpooledTemporaryFile` que pasa a disco a
partir de 1 MB, y una foto del móvil pesa más. Por eso el cuerpo se lee aquí, con un tope, en un
`bytearray`, y se parte con `python-multipart` sin ficheros temporales.
"""

from collections.abc import AsyncIterator
from dataclasses import dataclass, field

from python_multipart import MultipartParser
from python_multipart.multipart import parse_options_header

FIELD_NAME = "image"
# Cabeceras de multipart y campos pequeños que acompañan a la foto.
MULTIPART_OVERHEAD = 64 * 1024

_SIGNATURES: tuple[tuple[int, bytes], ...] = (
    (0, b"\xff\xd8\xff"),  # JPEG
    (0, b"\x89PNG\r\n\x1a\n"),  # PNG
    (8, b"WEBP"),  # WebP (RIFF....WEBP)
)


class UploadError(Exception):
    def __init__(self, code: str, status: int) -> None:
        super().__init__(code)
        self.code = code
        self.status = status


def invalid() -> UploadError:
    return UploadError("invalid_upload", 422)


def too_large() -> UploadError:
    return UploadError("image_too_large", 413)


def unsupported() -> UploadError:
    return UploadError("unsupported_image", 415)


def is_supported_image(data: bytes | bytearray) -> bool:
    head = bytes(data[:16])
    return any(head[offset : offset + len(sig)] == sig for offset, sig in _SIGNATURES)


async def read_body(
    stream: AsyncIterator[bytes], content_length: str | None, limit: int
) -> bytearray:
    """Cuerpo entero en memoria; `image_too_large` en cuanto pasa de `limit` (sin leer más)."""
    if content_length is not None:
        try:
            if int(content_length) > limit:
                raise too_large()
        except ValueError:
            raise invalid() from None
    body = bytearray()
    async for chunk in stream:
        body.extend(chunk)
        if len(body) > limit:
            body.clear()
            raise too_large()
    return body


@dataclass
class _Part:
    name: str = ""
    headers: dict[bytes, bytes] = field(default_factory=dict)
    data: bytearray = field(default_factory=bytearray)


def extract_image(content_type: str | None, body: bytearray, max_image_bytes: int) -> bytearray:
    """Bytes del campo `image`. Las demás partes se descartan."""
    kind, options = parse_options_header(content_type or "")
    boundary = options.get(b"boundary")
    if kind != b"multipart/form-data" or not boundary:
        raise invalid()

    parts: list[_Part] = []
    current = _Part()
    header_name = bytearray()
    header_value = bytearray()

    def on_part_begin() -> None:
        nonlocal current
        current = _Part()

    def on_header_field(data: bytes, start: int, end: int) -> None:
        header_name.extend(data[start:end])

    def on_header_value(data: bytes, start: int, end: int) -> None:
        header_value.extend(data[start:end])

    def on_header_end() -> None:
        current.headers[bytes(header_name).lower()] = bytes(header_value)
        header_name.clear()
        header_value.clear()

    def on_headers_finished() -> None:
        _, disposition = parse_options_header(current.headers.get(b"content-disposition", b""))
        current.name = disposition.get(b"name", b"").decode("utf-8", "replace")

    def on_part_data(data: bytes, start: int, end: int) -> None:
        if current.name == FIELD_NAME:
            current.data.extend(data[start:end])
            if len(current.data) > max_image_bytes:
                raise too_large()

    def on_part_end() -> None:
        parts.append(current)

    parser = MultipartParser(
        boundary,
        {
            "on_part_begin": on_part_begin,
            "on_header_field": on_header_field,
            "on_header_value": on_header_value,
            "on_header_end": on_header_end,
            "on_headers_finished": on_headers_finished,
            "on_part_data": on_part_data,
            "on_part_end": on_part_end,
        },
    )
    try:
        parser.write(bytes(body))
        parser.finalize()
    except UploadError:
        raise
    except Exception as exc:  # cuerpo mal formado: no se dice nada de su contenido
        raise invalid() from exc

    images = [p for p in parts if p.name == FIELD_NAME]
    if len(images) != 1 or not images[0].data:
        raise invalid()
    image = images[0].data
    if not is_supported_image(image):
        image.clear()
        raise unsupported()
    return image
