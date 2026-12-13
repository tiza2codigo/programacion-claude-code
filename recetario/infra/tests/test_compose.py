"""I1: puertos, redes y montajes del servidor de casa (RNF-4, RNF-5, D11, D14, D18).

Todo sale de `docker compose config`, así que no hace falta tener el stack en marcha.
"""

import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SERVICES = {"proxy", "web", "api", "vision", "ollama"}


def published_ports(service: dict) -> list:
    return [p for p in service.get("ports", []) if p.get("published")]


def volume(service: dict, target: str) -> dict:
    return next(v for v in service.get("volumes", []) if v["target"] == target)


def test_RNF_4_one_command_starts_the_five_containers(config):
    assert set(config["services"]) == SERVICES
    for name, service in config["services"].items():
        assert "healthcheck" in service, name
        assert service.get("restart") == "unless-stopped", name


def test_RNF_4_up_does_not_load_a_development_override():
    # Compose fusiona solo compose.override.yml (o docker-compose.override.yml) con `up`.
    for name in ("compose.override.yml", "compose.override.yaml", "docker-compose.override.yml"):
        assert not (REPO_ROOT / name).exists(), name
    assert (REPO_ROOT / "compose.dev.yml").exists()


def test_RNF_4_only_proxy_publishes_a_port(config):
    with_ports = {n for n, s in config["services"].items() if published_ports(s)}
    assert with_ports == {"proxy"}
    [port] = published_ports(config["services"]["proxy"])
    assert (port["published"], port["target"]) == ("8080", 8080)


def test_RNF_4_proxy_port_is_configurable(config_of):
    config = config_of(env={"RECETARIO_PORT": "9090"})
    [port] = published_ports(config["services"]["proxy"])
    assert port["published"] == "9090"


def test_RNF_5_ollama_is_only_in_the_internal_network_without_ports(config_of):
    for config in (
        config_of(),
        config_of(profiles=("setup",)),
        config_of(files=("compose.gpu.yml",)),
        config_of(files=("compose.dev.yml",)),
    ):
        ollama = config["services"]["ollama"]
        assert set(ollama["networks"]) == {"ollama"}
        assert config["networks"]["ollama"].get("internal") is True
        assert not ollama.get("ports")
        assert not published_ports(ollama)


def test_RNF_5_only_vision_shares_a_network_with_ollama(config):
    in_ollama_net = {n for n, s in config["services"].items() if "ollama" in s.get("networks", {})}
    assert in_ollama_net == {"ollama", "vision"}
    assert config["services"]["vision"]["environment"]["OLLAMA_URL"] == "http://ollama:11434"


def test_RNF_5_model_download_is_not_started_by_up(config, config_of):
    assert "ollama-pull" not in config["services"]
    pull = config_of(profiles=("setup",))["services"]["ollama-pull"]
    assert not pull.get("ports")
    assert "ollama" not in pull["networks"]


def test_RNF_3_api_does_not_depend_on_vision(config):
    assert "vision" not in config["services"]["api"].get("depends_on", {})
    # El proxy arranca aunque vision no llegue a estar sana.
    assert config["services"]["proxy"]["depends_on"]["vision"]["condition"] == "service_started"


def test_R1_data_is_mounted_read_only(config):
    data = volume(config["services"]["api"], "/data")
    assert data["type"] == "bind"
    assert Path(data["source"]) == REPO_ROOT / "data"
    assert data["read_only"] is True
    env = config["services"]["api"]["environment"]
    assert env["RECETARIO_DATA_DIR"] == "/data"


def test_D4_house_database_lives_in_a_named_volume(config):
    db = volume(config["services"]["api"], "/var/lib/recetario")
    assert (db["type"], db["source"]) == ("volume", "api-db")
    assert config["services"]["api"]["environment"]["RECETARIO_DB_PATH"].startswith(
        "/var/lib/recetario/"
    )


def test_CA_09_5_vision_cannot_write_to_disk(config):
    vision = config["services"]["vision"]
    assert vision.get("read_only") is True
    assert not vision.get("volumes")
    assert not vision.get("tmpfs")


def test_D11_models_default_to_a_named_volume(config):
    models = volume(config["services"]["ollama"], "/root/.ollama/models")
    assert (models["type"], models["source"]) == ("volume", "ollama-models")
    assert models.get("read_only", False) is False


def test_D11_models_location_is_configurable(config_of):
    config = config_of(env={"OLLAMA_MODELS_DIR": "/srv/ollama/models", "OLLAMA_MODELS_MODE": "ro"})
    models = volume(config["services"]["ollama"], "/root/.ollama/models")
    assert (models["type"], models["source"]) == ("bind", "/srv/ollama/models")
    assert models["read_only"] is True


def test_D11_vision_model_is_configurable(config, config_of):
    assert config["services"]["vision"]["environment"]["VISION_MODEL"] == "qwen3-vl:2b-instruct"
    other = config_of(env={"VISION_MODEL": "qwen2.5vl:7b"})
    assert other["services"]["vision"]["environment"]["VISION_MODEL"] == "qwen2.5vl:7b"


def test_CA_08_1_proxy_serves_web_api_and_vision_from_one_origin():
    caddyfile = (REPO_ROOT / "infra" / "Caddyfile").read_text("utf-8")
    routes = dict(re.findall(r"handle\s*(\S*)\s*\{\s*reverse_proxy\s+(\S+)", caddyfile))
    # `handle {` sin ruta es el resto: la web.
    assert routes == {"/api/*": "api:8000", "/vision/*": "vision:8001", "": "web:8080"}
    assert re.search(r"^:8080\s*\{", caddyfile, re.MULTILINE)
    assert "auto_https off" in caddyfile


# Los marcadores como `http://<ip-del-servidor>:8080` no son direcciones y no cuentan.
URL = re.compile(r"\bhttps?://([A-Za-z0-9][A-Za-z0-9.-]*)")
IPV4 = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
EMAIL = re.compile(r"\b[\w.+-]+@([\w-]+\.[\w.-]+)\b")


# La única dirección pública que se nombra: la de la versión publicada, en el README (D22).
PUBLISHED_HOSTS = {"README.md": {"tiza2codigo.github.io"}}


def test_RNF_4_install_docs_use_only_localhost_addresses():
    for name in ("README.md", "docs/INSTALLATION.md", ".env.example", "docker-compose.yml"):
        text = (REPO_ROOT / name).read_text("utf-8")
        hosts = set(URL.findall(text)) - PUBLISHED_HOSTS.get(name, set())
        assert hosts <= {"localhost", "127.0.0.1", "ollama", "api", "vision", "web"}, (name, hosts)
        assert set(IPV4.findall(text)) <= {"127.0.0.1"}, name
        assert {d for d in EMAIL.findall(text)} <= {"example.com"}, name
