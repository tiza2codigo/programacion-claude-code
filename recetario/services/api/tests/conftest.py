import sqlite3
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import REPO_ROOT
from app.db import connect
from app.loader import init_db
from app.main import create_app

DATA_DIR = REPO_ROOT / "data"


@pytest.fixture
def db_path(tmp_path: Path) -> Path:
    return tmp_path / "recetario.db"


@pytest.fixture
def conn(db_path: Path) -> Iterator[sqlite3.Connection]:
    """Base recién cargada desde `data/`."""
    connection = connect(db_path)
    init_db(connection, DATA_DIR)
    try:
        yield connection
    finally:
        connection.close()


@pytest.fixture
def client(db_path: Path) -> Iterator[TestClient]:
    with TestClient(create_app(data_dir=DATA_DIR, db_path=db_path)) as test_client:
        yield test_client
