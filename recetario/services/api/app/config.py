"""Rutas de los datos y de la base, configurables con variables de entorno."""

import os
from pathlib import Path

API_ROOT = Path(__file__).resolve().parents[1]
# En el repositorio, la raíz; en la imagen (`/app/app/config.py`) no hay repositorio y queda `/`,
# así que allí las rutas llegan siempre por variables de entorno.
REPO_ROOT = API_ROOT.parent.parent


def data_dir() -> Path:
    """Carpeta con `data/*.json` (en Compose, montada en solo lectura)."""
    return Path(os.environ.get("RECETARIO_DATA_DIR", REPO_ROOT / "data"))


def db_path() -> Path:
    """Fichero SQLite con el catálogo derivado y los datos de la casa."""
    return Path(os.environ.get("RECETARIO_DB_PATH", API_ROOT / "var" / "recetario.db"))
