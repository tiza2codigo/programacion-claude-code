import os
import tempfile
from pathlib import Path

import pytest

# La base de datos de pruebas se fija antes de importar la app.
_tmpdir = tempfile.TemporaryDirectory(prefix="tablero-tests-")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(_tmpdir.name) / 'test.db'}"

from fastapi.testclient import TestClient  # noqa: E402

from api import seed  # noqa: E402
from api.main import app  # noqa: E402

PASSWORD = "cambiame123"


@pytest.fixture(scope="session", autouse=True)
def _migrated():
    seed.migrate()
    yield
    _tmpdir.cleanup()


@pytest.fixture(autouse=True)
def _seeded(_migrated):
    seed.seed()


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def login(client: TestClient, username: str, password: str = PASSWORD) -> TestClient:
    r = client.post("/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return client


@pytest.fixture
def leo(client):
    return login(client, "leo")


@pytest.fixture
def ana():
    with TestClient(app) as c:
        yield login(c, "ana")
