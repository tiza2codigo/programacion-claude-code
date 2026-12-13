"""CORS de la API publicada (D22).

En el servidor de casa la web llega por el mismo origen (D14) y la API no envía cabeceras CORS.
La API publicada solo deja leer sus respuestas al navegador desde la web publicada.
"""

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import create_app
from tests.conftest import DATA_DIR

# El origen real de la web publicada se fija en services/api/Dockerfile.render; aquí basta uno
# cualquiera de `localhost` (D21).
WEB_ORIGIN = "http://localhost:5173"
OTHER_ORIGIN = "http://localhost:9999"


@pytest.fixture
def published(db_path: Path) -> Iterator[TestClient]:
    app = create_app(data_dir=DATA_DIR, db_path=db_path, cors_origins=[WEB_ORIGIN])
    with TestClient(app) as test_client:
        yield test_client


def _preflight(client: TestClient, origin: str, method: str = "POST") -> dict[str, str]:
    response = client.options(
        "/api/shopping-list",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "content-type",
        },
    )
    return {"status": str(response.status_code), **response.headers}


def test_D22_home_server_sends_no_cors_headers(client: TestClient) -> None:
    response = client.get("/api/health", headers={"Origin": WEB_ORIGIN})
    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers


def test_D22_published_api_allows_the_published_web(published: TestClient) -> None:
    response = published.get("/api/recipes", headers={"Origin": WEB_ORIGIN})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == WEB_ORIGIN
    assert "access-control-allow-credentials" not in response.headers

    preflight = _preflight(published, WEB_ORIGIN)
    assert preflight["status"] == "200"
    assert preflight["access-control-allow-origin"] == WEB_ORIGIN
    assert "content-type" in preflight["access-control-allow-headers"].lower()


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH"])
def test_D22_published_api_allows_the_methods_the_client_uses(
    published: TestClient, method: str
) -> None:
    assert method in _preflight(published, WEB_ORIGIN, method)["access-control-allow-methods"]


def test_D22_published_api_rejects_other_origins(published: TestClient) -> None:
    response = published.get("/api/recipes", headers={"Origin": OTHER_ORIGIN})
    assert "access-control-allow-origin" not in response.headers

    preflight = _preflight(published, OTHER_ORIGIN)
    assert preflight["status"] == "400"
    assert "access-control-allow-origin" not in preflight


def test_D22_published_api_does_not_allow_delete(published: TestClient) -> None:
    assert _preflight(published, WEB_ORIGIN, "DELETE")["status"] == "400"


def test_D22_cors_origins_come_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("RECETARIO_CORS_ORIGINS", raising=False)
    assert config.cors_origins() == []
    monkeypatch.setenv("RECETARIO_CORS_ORIGINS", f" {WEB_ORIGIN}/ , {OTHER_ORIGIN},")
    assert config.cors_origins() == [WEB_ORIGIN, OTHER_ORIGIN]


def test_D22_create_app_reads_cors_origins_from_the_environment(
    monkeypatch: pytest.MonkeyPatch, db_path: Path
) -> None:
    monkeypatch.setenv("RECETARIO_CORS_ORIGINS", WEB_ORIGIN)
    with TestClient(create_app(data_dir=DATA_DIR, db_path=db_path)) as test_client:
        response = test_client.get("/api/health", headers={"Origin": WEB_ORIGIN})
    assert response.headers["access-control-allow-origin"] == WEB_ORIGIN
