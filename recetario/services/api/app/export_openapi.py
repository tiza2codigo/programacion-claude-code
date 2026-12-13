"""Exporta el contrato a `contracts/openapi-api.json` (D3).

    uv run python -m app.export_openapi           # escribe el fichero
    uv run python -m app.export_openapi --check   # falla si no coincide

Después de exportar hay que regenerar los tipos del cliente:
`pnpm --filter @recetario/client generate`.
"""

import argparse
import json
import sys

from app.config import REPO_ROOT
from app.main import create_app

CONTRACT_PATH = REPO_ROOT / "contracts" / "openapi-api.json"


def render_openapi() -> str:
    schema = create_app().openapi()
    return json.dumps(schema, indent=2, ensure_ascii=False) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="solo comprueba, no escribe")
    args = parser.parse_args(argv)

    rendered = render_openapi()
    if args.check:
        current = CONTRACT_PATH.read_text("utf-8") if CONTRACT_PATH.exists() else ""
        if current != rendered:
            print(f"{CONTRACT_PATH} no coincide con la API. Exporta el contrato.", file=sys.stderr)
            return 1
        return 0
    CONTRACT_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONTRACT_PATH.write_text(rendered, "utf-8")
    print(f"Contrato escrito en {CONTRACT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
