"""Configuración de Compose tal como la resuelve `docker compose config` (no hace falta el demonio).

Se ejecuta con un entorno limpio y un `.env` vacío, para probar los valores por defecto aunque en
el equipo haya un `.env` local.
"""

import json
import os
import subprocess
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
COMPOSE_FILE = REPO_ROOT / "docker-compose.yml"

Config = dict[str, Any]


def compose_config(
    tmp_path: Path,
    *,
    env: dict[str, str] | None = None,
    files: tuple[str, ...] = (),
    profiles: tuple[str, ...] = (),
) -> Config:
    env_file = tmp_path / "empty.env"
    env_file.write_text("")
    cmd = ["docker", "compose", "--project-directory", str(REPO_ROOT), "--env-file", str(env_file)]
    if files:
        for name in ("docker-compose.yml", *files):
            cmd += ["-f", str(REPO_ROOT / name)]
    for profile in profiles:
        cmd += ["--profile", profile]
    cmd += ["config", "--format", "json"]
    clean_env = {k: v for k, v in os.environ.items() if k in {"PATH", "HOME", "DOCKER_CONFIG"}}
    result = subprocess.run(
        cmd, env={**clean_env, **(env or {})}, capture_output=True, text=True, check=True
    )
    return json.loads(result.stdout)


@pytest.fixture
def config_of(tmp_path: Path) -> Callable[..., Config]:
    def build(**kwargs: Any) -> Config:
        return compose_config(tmp_path, **kwargs)

    return build


@pytest.fixture
def config(config_of: Callable[..., Config]) -> Config:
    return config_of()
