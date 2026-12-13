"""Servicio de visión (V1): CA-08.2, CA-09.5, CA-09.6, RNF-1 (lado servidor) y D11–D13."""

import base64
import json
import logging

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app import config, ollama_client
from app.export_openapi import CONTRACT_PATH, render_openapi
from app.main import create_app
from tests.conftest import MODEL, OLLAMA_URL, Watch, chat_reply, make_png, tags_reply

PNG = make_png()


def _detect(client: TestClient, image: bytes = PNG, mime: str = "image/png") -> httpx.Response:
    return client.post("/vision/detect", files={"image": ("photo.png", image, mime)})


# --- CA-08.2: estado del servicio de visión ---------------------------------------------------


def test_CA_08_2_health_ok_when_ollama_has_the_model(
    client: TestClient, ollama: respx.MockRouter
) -> None:
    ollama.get("/api/tags").respond(json=tags_reply("llava:7b", MODEL))
    response = client.get("/vision/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "model": MODEL}


def test_CA_08_2_health_no_model_when_ollama_lacks_it(
    client: TestClient, ollama: respx.MockRouter
) -> None:
    ollama.get("/api/tags").respond(json=tags_reply("llava:7b"))
    assert client.get("/vision/health").json() == {"status": "no-model", "model": MODEL}


@pytest.mark.parametrize(
    "failure",
    [
        httpx.ConnectError("refused"),
        httpx.ConnectTimeout("slow"),
        httpx.Response(500),
        httpx.Response(200, text="<html>"),
    ],
    ids=["connect", "timeout", "500", "not-json"],
)
def test_CA_08_2_health_ollama_down_when_it_does_not_answer(
    client: TestClient, ollama: respx.MockRouter, failure: object
) -> None:
    route = ollama.get("/api/tags")
    if isinstance(failure, httpx.Response):
        route.mock(return_value=failure)
    else:
        route.mock(side_effect=failure)
    assert client.get("/vision/health").json() == {"status": "ollama-down", "model": MODEL}


def test_CA_08_2_model_name_without_tag_means_latest(
    client: TestClient, ollama: respx.MockRouter, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("VISION_MODEL", "llava")
    ollama.get("/api/tags").respond(json=tags_reply("llava:latest"))
    assert client.get("/vision/health").json() == {"status": "ok", "model": "llava"}


# --- Detección ------------------------------------------------------------------------------


def test_D10_detect_returns_the_raw_names_of_the_model(
    client: TestClient, ollama: respx.MockRouter
) -> None:
    chat = ollama.post("/api/chat").respond(
        json=chat_reply(["Huevos", "leche", "  tomate  ", "", "leche", 3, "aceite de oliva"])
    )
    response = _detect(client)
    assert response.status_code == 200, response.text
    # Sin vacíos ni repetidos exactos; la normalización contra el catálogo la hace la API.
    assert response.json() == {"names": ["Huevos", "leche", "tomate", "aceite de oliva"]}

    sent = json.loads(chat.calls.last.request.content)
    assert sent["model"] == MODEL
    assert sent["stream"] is False
    assert sent["format"] == ollama_client.NAMES_SCHEMA
    assert sent["options"] == ollama_client.GENERATION_OPTIONS
    [message] = sent["messages"]
    assert message["images"] == [base64.b64encode(PNG).decode("ascii")]
    assert "español" in message["content"]


def test_D11_model_is_configurable(
    client: TestClient, ollama: respx.MockRouter, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("VISION_MODEL", "llava:7b")
    chat = ollama.post("/api/chat").respond(json=chat_reply(["queso"]))
    assert _detect(client).json() == {"names": ["queso"]}
    assert json.loads(chat.calls.last.request.content)["model"] == "llava:7b"


def test_D13_model_loops_are_bounded_by_items_and_tokens() -> None:
    # qwen3-vl:2b repetía «cereza» hasta agotar los 50 s: el esquema y las opciones lo acotan.
    assert ollama_client.NAMES_SCHEMA["properties"]["ingredients"]["maxItems"] == 25
    assert ollama_client.GENERATION_OPTIONS["repeat_penalty"] > 1
    assert ollama_client.GENERATION_OPTIONS["num_predict"] <= 300


def test_D10_names_are_capped_at_the_schema_limit(
    client: TestClient, ollama: respx.MockRouter
) -> None:
    many = [f"{name} {n}" for n in range(20) for name in ("huevo", "leche")]
    ollama.post("/api/chat").respond(json=chat_reply(many))
    assert _detect(client).json() == {"names": many[:25]}


def test_CA_09_7_no_food_in_the_photo_returns_no_names(
    client: TestClient, ollama: respx.MockRouter
) -> None:
    ollama.post("/api/chat").respond(json=chat_reply([]))
    assert _detect(client).json() == {"names": []}


@pytest.mark.parametrize(
    "content", ["no veo nada", '{"food": ["huevo"]}', '{"ingredients": "huevo"}', "[]"]
)
def test_D10_answer_without_the_schema_is_a_bad_model_response(
    client: TestClient, ollama: respx.MockRouter, content: str
) -> None:
    ollama.post("/api/chat").respond(json=chat_reply(content=content))
    response = _detect(client)
    assert response.status_code == 502
    assert response.json() == {"detail": {"code": "bad_model_response"}}


def test_D10_jpeg_and_webp_are_accepted(client: TestClient, ollama: respx.MockRouter) -> None:
    ollama.post("/api/chat").respond(json=chat_reply(["pera"]))
    jpeg = b"\xff\xd8\xff\xe0" + bytes(64)
    webp = b"RIFF\x00\x00\x00\x00WEBPVP8 " + bytes(64)
    assert _detect(client, jpeg, "image/jpeg").status_code == 200
    assert _detect(client, webp, "image/webp").status_code == 200


# --- Entrada no válida ----------------------------------------------------------------------


def test_D12_photo_over_the_limit_is_rejected_without_calling_ollama(
    client: TestClient, ollama: respx.MockRouter, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("VISION_MAX_IMAGE_BYTES", "1000")
    chat = ollama.post("/api/chat").respond(json=chat_reply(["pera"]))
    response = _detect(client, make_png(40, 40))
    assert response.status_code == 413
    assert response.json() == {"detail": {"code": "image_too_large"}}
    assert not chat.called
    # Justo por debajo del límite, pasa.
    assert len(make_png(16, 16)) < 1000
    assert _detect(client, make_png(16, 16)).status_code == 200


def test_D12_default_limit_is_10_mb() -> None:
    assert config.max_image_bytes() == 10 * 1024 * 1024


def test_D12_body_over_the_limit_is_rejected_by_its_declared_length(
    client: TestClient, ollama: respx.MockRouter, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("VISION_MAX_IMAGE_BYTES", "1000")
    response = client.post(
        "/vision/detect",
        content=b"x" * 200_000,
        headers={"content-type": "multipart/form-data; boundary=x"},
    )
    assert response.status_code == 413


def test_D10_not_an_image_is_rejected(client: TestClient, ollama: respx.MockRouter) -> None:
    chat = ollama.post("/api/chat").respond(json=chat_reply(["pera"]))
    response = _detect(client, b"%PDF-1.7 hola", "image/png")
    assert response.status_code == 415
    assert response.json() == {"detail": {"code": "unsupported_image"}}
    assert not chat.called


@pytest.mark.parametrize(
    "kwargs",
    [
        {"files": {"photo": ("photo.png", PNG, "image/png")}},
        {"files": {"image": ("photo.png", b"", "image/png")}},
        {"json": {"image": "aGVsbG8="}},
        {"content": b"--x\r\nbroken", "headers": {"content-type": "multipart/form-data"}},
    ],
    ids=["other-field", "empty", "json", "no-boundary"],
)
def test_D10_upload_without_an_image_field_is_invalid(
    client: TestClient, ollama: respx.MockRouter, kwargs: dict
) -> None:
    response = client.post("/vision/detect", **kwargs)
    assert response.status_code == 422
    assert response.json() == {"detail": {"code": "invalid_upload"}}


# --- CA-09.6: tiempo límite y Ollama caído ---------------------------------------------------


def test_CA_09_6_ollama_timeout_returns_504(client: TestClient, ollama: respx.MockRouter) -> None:
    ollama.post("/api/chat").mock(side_effect=httpx.ReadTimeout("slow"))
    response = _detect(client)
    assert response.status_code == 504
    assert response.json() == {"detail": {"code": "vision_timeout"}}


def test_CA_09_6_vision_waits_50_seconds_for_ollama(
    client: TestClient, ollama: respx.MockRouter
) -> None:
    # D13: el cliente espera 60 s; `vision`, 50, para responder antes con un 504 claro.
    assert config.ollama_timeout() == 50
    chat = ollama.post("/api/chat").respond(json=chat_reply(["pera"]))
    _detect(client)
    timeout = chat.calls.last.request.extensions["timeout"]
    assert timeout["read"] == 50 and timeout["connect"] == 5


def test_CA_09_6_ollama_down_returns_503(client: TestClient, ollama: respx.MockRouter) -> None:
    ollama.post("/api/chat").mock(side_effect=httpx.ConnectError("refused"))
    response = _detect(client)
    assert response.status_code == 503
    assert response.json() == {"detail": {"code": "ollama_down"}}


def test_CA_09_6_missing_model_returns_503_no_model(
    client: TestClient, ollama: respx.MockRouter
) -> None:
    ollama.post("/api/chat").respond(404, json={"error": f"model '{MODEL}' not found"})
    response = _detect(client)
    assert response.status_code == 503
    assert response.json() == {"detail": {"code": "no_model"}}


def test_CA_09_6_ollama_error_returns_503(client: TestClient, ollama: respx.MockRouter) -> None:
    ollama.post("/api/chat").respond(500, json={"error": "out of memory"})
    assert _detect(client).json() == {"detail": {"code": "ollama_down"}}


# --- CA-09.5: la foto no se guarda ni se registra -------------------------------------------


@pytest.mark.parametrize("outcome", ["ok", "timeout", "bad-answer"])
def test_CA_09_5_photo_is_never_written_to_disk(
    client: TestClient, ollama: respx.MockRouter, watch: Watch, outcome: str
) -> None:
    route = ollama.post("/api/chat")
    if outcome == "ok":
        route.respond(json=chat_reply(["huevo"]))
    elif outcome == "timeout":
        route.mock(side_effect=httpx.ReadTimeout("slow"))
    else:
        route.respond(json=chat_reply(content="nada"))
    # 3 MB: más que el umbral a partir del cual Starlette pasaría un fichero subido a disco.
    big = make_png(1000, 1000)
    assert len(big) > 3_000_000

    response = _detect(client, big)
    assert response.status_code in {200, 502, 504}
    assert route.called
    assert watch.writes == []


def test_CA_09_5_the_disk_watch_sees_spooled_uploads(tmp_path: object, watch: Watch) -> None:
    # Control: lo que hace `UploadFile` con una foto de más de 1 MB sí se detecta.
    import tempfile

    with tempfile.SpooledTemporaryFile(max_size=1024 * 1024) as spooled:
        spooled.write(make_png(1000, 1000))
    assert watch.writes


def test_CA_09_5_photo_is_not_in_the_logs(
    client: TestClient, ollama: respx.MockRouter, caplog: pytest.LogCaptureFixture
) -> None:
    ollama.post("/api/chat").respond(json=chat_reply(["huevo"]))
    image = make_png(32, 32, seed=7)
    encoded = base64.b64encode(image).decode("ascii")
    with caplog.at_level(logging.DEBUG):
        assert _detect(client, image).status_code == 200
        ollama.post("/api/chat").mock(side_effect=httpx.ReadTimeout("slow"))
        assert _detect(client, image).status_code == 504

    assert caplog.records, "el servicio registra el análisis"
    text = "\n".join(f"{r.getMessage()} {r.args!r} {r.exc_text or ''}" for r in caplog.records)
    assert encoded[:64] not in text
    assert repr(image[16:48]) not in text
    assert "huevo" not in text  # tampoco la respuesta del modelo


def test_CA_09_5_photo_buffers_are_emptied_after_the_analysis(
    client: TestClient, ollama: respx.MockRouter, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app import upload

    kept: list[bytearray] = []
    original = upload.extract_image

    def spy(*args: object) -> bytearray:
        image = original(*args)  # type: ignore[arg-type]
        kept.append(image)
        return image

    monkeypatch.setattr(upload, "extract_image", spy)
    ollama.post("/api/chat").mock(side_effect=httpx.ReadTimeout("slow"))
    assert _detect(client).status_code == 504
    assert kept == [bytearray()]


# --- RNF-1 (lado servidor): la única salida es Ollama ----------------------------------------


def test_RNF_1_the_only_outgoing_request_is_to_ollama(
    client: TestClient, ollama: respx.MockRouter, watch: Watch
) -> None:
    ollama.get("/api/tags").respond(json=tags_reply(MODEL))
    ollama.post("/api/chat").respond(json=chat_reply(["huevo"]))

    assert client.get("/vision/health").status_code == 200
    assert _detect(client).status_code == 200

    urls = [str(call.request.url) for call in ollama.calls]
    assert urls == [f"{OLLAMA_URL}/api/tags", f"{OLLAMA_URL}/api/chat"]
    # Y nada sale por debajo de httpx: ningún socket se conecta a ningún sitio.
    assert watch.connects == []


def test_RNF_1_photo_only_travels_to_ollama(client: TestClient, ollama: respx.MockRouter) -> None:
    chat = ollama.post("/api/chat").respond(json=chat_reply(["huevo"]))
    assert _detect(client).status_code == 200
    assert len(ollama.calls) == 1
    assert base64.b64encode(PNG) in chat.calls.last.request.content


# --- Configuración --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("http://localhost:11434", "http://localhost:11434"),
        ("http://localhost:11434/", "http://localhost:11434"),
        ("localhost", "http://localhost:11434"),
        ("localhost:11500", "http://localhost:11500"),
        ("127.0.0.1", "http://127.0.0.1:11434"),
        ("0.0.0.0", "http://127.0.0.1:11434"),
        ("0.0.0.0:11434", "http://127.0.0.1:11434"),
        ("http://[::1]:11434", "http://[::1]:11434"),
    ],
)
def test_D11_ollama_address_is_normalized(value: str, expected: str) -> None:
    assert config.normalize_ollama_url(value) == expected


def test_D11_ollama_url_falls_back_to_ollama_host(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("OLLAMA_URL")
    assert config.ollama_url() == "http://ollama:11434"
    monkeypatch.setenv("OLLAMA_HOST", "localhost")
    assert config.ollama_url() == "http://localhost:11434"
    monkeypatch.setenv("OLLAMA_URL", "http://localhost:11500")
    assert config.ollama_url() == "http://localhost:11500"


def test_D11_default_model() -> None:
    assert config.model() == MODEL


# --- Contrato -------------------------------------------------------------------------------


def test_D3_vision_contract_matches_the_service() -> None:
    assert CONTRACT_PATH.exists(), "Falta el contrato: uv run python -m app.export_openapi"
    assert CONTRACT_PATH.read_text("utf-8") == render_openapi(), (
        "El contrato no coincide con el servicio: exporta con `uv run python -m app.export_openapi`"
        " y regenera los tipos con `pnpm --filter @recetario/client generate`."
    )


def test_D3_vision_serves_the_architecture_routes() -> None:
    paths = create_app().openapi()["paths"]
    served = {(method.upper(), path) for path, ops in paths.items() for method in ops}
    assert served == {("GET", "/vision/health"), ("POST", "/vision/detect")}
    detect = paths["/vision/detect"]["post"]
    assert "multipart/form-data" in detect["requestBody"]["content"]
